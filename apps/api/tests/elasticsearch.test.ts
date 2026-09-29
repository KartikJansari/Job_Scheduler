import { describe, it, expect, vi, beforeEach } from 'vitest';
import { ElasticsearchService } from '../src/integrations/elasticsearch/elasticsearch.service.js';
import { prisma } from '../src/utils/db.js';

describe('ElasticsearchService (Full-Text Search Engine)', () => {
  let esService: ElasticsearchService;

  beforeEach(() => {
    vi.restoreAllMocks();
    esService = new ElasticsearchService();
  });

  it('performs fallback search through relational database when Elasticsearch client is null', async () => {
    const mockEmails = [
      {
        id: 'email-es-1',
        recipient: 'john.smith@domain.com',
        subject: 'Meeting follow-up - Scheduled',
        body: 'Hi John, just wanted to follow up on our meeting',
        status: 'SCHEDULED',
        scheduledAt: new Date('2026-09-30T10:00:00Z'),
        sentAt: null,
        campaignId: 'camp-1',
        userId: 'user-123',
        previewUrl: null,
        sender: {
          email: 'oliver.brown@domain.io',
          displayName: 'Oliver Brown',
        },
      },
    ];

    const findManySpy = vi.spyOn(prisma.scheduledEmail, 'findMany').mockResolvedValue(mockEmails as any);

    const results = await esService.searchEmails('user-123', 'follow-up');

    expect(findManySpy).toHaveBeenCalledWith({
      where: {
        userId: 'user-123',
        OR: [
          { recipient: { contains: 'follow-up', mode: 'insensitive' } },
          { subject: { contains: 'follow-up', mode: 'insensitive' } },
          { body: { contains: 'follow-up', mode: 'insensitive' } },
          { sender: { email: { contains: 'follow-up', mode: 'insensitive' } } },
          { sender: { displayName: { contains: 'follow-up', mode: 'insensitive' } } },
        ],
      },
      include: { sender: true },
      take: 50,
      orderBy: { createdAt: 'desc' },
    });

    expect(results.length).toBe(1);
    expect(results[0].recipient).toBe('john.smith@domain.com');
    expect(results[0].subject).toBe('Meeting follow-up - Scheduled');
  });

  it('filters results strictly by userId for multi-tenant isolation', async () => {
    const findManySpy = vi.spyOn(prisma.scheduledEmail, 'findMany').mockResolvedValue([]);

    await esService.searchEmails('tenant-alpha', 'test-query');

    expect(findManySpy).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({
          userId: 'tenant-alpha',
        }),
      })
    );
  });
});
