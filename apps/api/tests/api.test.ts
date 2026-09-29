import { describe, it, expect, vi, beforeEach } from 'vitest';
import request from 'supertest';
import { createApp } from '../src/app.js';
import { prisma } from '../src/utils/db.js';
import { signToken, hashPassword } from '../src/utils/crypto.js';
import { elasticsearchService } from '../src/integrations/elasticsearch/elasticsearch.service.js';
vi.mock('../src/utils/db.js', () => ({
  prisma: {
    user: {
      findUnique: vi.fn(),
      create: vi.fn(),
      update: vi.fn(),
    },
    sender: {
      create: vi.fn(),
      findFirst: vi.fn(),
    },
    campaign: {
      create: vi.fn(),
      findMany: vi.fn(),
    },
    scheduledEmail: {
      createMany: vi.fn(),
      update: vi.fn(),
    },
    $queryRaw: vi.fn().mockResolvedValue([1]),
  },
  checkDatabaseHealth: vi.fn().mockResolvedValue(true),
}));

vi.mock('../src/utils/redis.js', () => ({
  checkRedisHealth: vi.fn().mockResolvedValue(true),
  getRedisClient: vi.fn().mockReturnValue({}),
}));

vi.mock('../src/routes/admin.routes.js', async () => {
  const { Router } = await import('express');
  return { default: Router() };
});

vi.mock('../src/queues/email.queue.js', () => ({
  getEmailQueue: () => ({
    add: vi.fn().mockResolvedValue({ id: 'mock-bull-job-id' }),
  }),
}));

describe('ReachInbox API Integration Tests', () => {
  const app = createApp();
  const testUser = {
    id: '11111111-1111-1111-1111-111111111111',
    email: 'test@reachinbox.ai',
    name: 'Oliver Queen',
    avatarUrl: null,
  };
  const validToken = signToken({ userId: testUser.id, email: testUser.email });

  beforeEach(() => {
    vi.clearAllMocks();
  });

  describe('GET /api/health', () => {
    it('returns healthy status when services are operational', async () => {
      const dbModule = await import('../src/utils/db.js');
      const redisModule = await import('../src/utils/redis.js');
      vi.mocked(dbModule.checkDatabaseHealth).mockResolvedValue(true);
      vi.mocked(redisModule.checkRedisHealth).mockResolvedValue(true);
      vi.spyOn(elasticsearchService, 'checkHealth').mockResolvedValue(true);

      const res = await request(app).get('/api/health');
      expect(res.status).toBe(200);
      expect(res.body.status).toBe('healthy');
      expect(res.body.services.database.status).toBe('up');
    });
  });

  describe('Authentication Routes', () => {
    it('rejects /api/auth/me without token', async () => {
      const res = await request(app).get('/api/auth/me');
      expect(res.status).toBe(401);
      expect(res.body.success).toBe(false);
    });

    it('returns user profile for valid auth token', async () => {
      vi.spyOn(prisma.user, 'findUnique').mockResolvedValue(testUser as any);

      const res = await request(app)
        .get('/api/auth/me')
        .set('Authorization', `Bearer ${validToken}`);

      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
      expect(res.body.data.user.email).toBe(testUser.email);
    });

    it('registers a new user and sets cookie', async () => {
      vi.spyOn(prisma.user, 'findUnique').mockResolvedValue(null);
      vi.spyOn(prisma.user, 'create').mockResolvedValue({
        id: 'new-user-id',
        email: 'newuser@reachinbox.ai',
        name: 'New User',
      } as any);
      vi.spyOn(prisma.sender, 'create').mockResolvedValue({} as any);

      const res = await request(app)
        .post('/api/auth/register')
        .send({
          email: 'newuser@reachinbox.ai',
          password: 'password123',
          name: 'New User',
        });

      expect(res.status).toBe(201);
      expect(res.body.success).toBe(true);
      expect(res.body.data.user.email).toBe('newuser@reachinbox.ai');
      expect(res.headers['set-cookie']).toBeDefined();
    });

    it('authenticates user with valid credentials', async () => {
      const hashedPassword = await hashPassword('password123');
      vi.spyOn(prisma.user, 'findUnique').mockResolvedValue({
        id: testUser.id,
        email: testUser.email,
        name: testUser.name,
        passwordHash: hashedPassword,
      } as any);

      const res = await request(app)
        .post('/api/auth/login')
        .send({
          email: testUser.email,
          password: 'password123',
        });

      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
      expect(res.body.data.token).toBeDefined();
    });
  });

  describe('POST /api/upload/leads (CSV/TXT Lead Parser)', () => {
    it('parses valid CSV lead file and deduplicates detected emails', async () => {
      vi.spyOn(prisma.user, 'findUnique').mockResolvedValue(testUser as any);

      const csvContent = 'name,email\nJohn Doe,john@example.com\nJane Doe,jane@example.com\nJohn Duplicate,john@example.com';

      const res = await request(app)
        .post('/api/upload/leads')
        .set('Authorization', `Bearer ${validToken}`)
        .attach('file', Buffer.from(csvContent), 'leads.csv');

      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
      expect(res.body.data.count).toBe(2);
      expect(res.body.data.emails).toContain('john@example.com');
      expect(res.body.data.emails).toContain('jane@example.com');
    });

    it('rejects empty upload file', async () => {
      vi.spyOn(prisma.user, 'findUnique').mockResolvedValue(testUser as any);

      const res = await request(app)
        .post('/api/upload/leads')
        .set('Authorization', `Bearer ${validToken}`)
        .attach('file', Buffer.from(''), 'empty.csv');

      expect(res.status).toBe(400);
      expect(res.body.success).toBe(false);
    });
  });

  describe('Campaign Scheduling & Elasticsearch Search', () => {
    it('validates required fields for campaign creation', async () => {
      vi.spyOn(prisma.user, 'findUnique').mockResolvedValue(testUser as any);

      const res = await request(app)
        .post('/api/campaigns')
        .set('Authorization', `Bearer ${validToken}`)
        .send({
          subject: '', // Missing senderId, body, recipients
        });

      expect(res.status).toBe(400);
      expect(res.body.success).toBe(false);
    });

    it('searches emails strictly filtered by authenticated userId', async () => {
      vi.spyOn(prisma.user, 'findUnique').mockResolvedValue(testUser as any);
      const searchSpy = vi.spyOn(elasticsearchService, 'searchEmails').mockResolvedValue([
        {
          id: 'email-1',
          recipient: 'lead@domain.com',
          sender: 'sender@reachinbox.ai',
          subject: 'Meeting Proposal',
          body: 'Hello, let us meet',
          status: 'SENT',
          scheduledAt: new Date().toISOString(),
          campaignId: 'camp-1',
          userId: testUser.id,
        },
      ]);

      const res = await request(app)
        .get('/api/emails/search?q=Proposal')
        .set('Authorization', `Bearer ${validToken}`);

      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
      expect(searchSpy).toHaveBeenCalledWith(testUser.id, 'Proposal');
      expect(res.body.data.length).toBe(1);
    });
  });
});
