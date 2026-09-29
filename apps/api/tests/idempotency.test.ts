import { describe, it, expect, vi, beforeEach } from 'vitest';
import { processEmailJob } from '../src/workers/email.worker.js';
import { prisma } from '../src/utils/db.js';
import { etherealService } from '../src/integrations/smtp/ethereal.service.js';
import { elasticsearchService } from '../src/integrations/elasticsearch/elasticsearch.service.js';
import { rateLimiterService } from '../src/services/rate-limiter.service.js';
import { minDelayService } from '../src/services/min-delay.service.js';

describe('Idempotency & Duplicate Protection', () => {
  const mockEmailId = 'email-uuid-12345';
  const mockJobData = {
    emailId: mockEmailId,
    campaignId: 'camp-123',
    userId: 'user-123',
    senderId: 'sender-123',
    senderEmail: 'sender@example.com',
    senderDisplayName: 'Sender Name',
    recipient: 'recipient@example.com',
    subject: 'Test Subject',
    body: 'Test Body',
    scheduledAt: new Date().toISOString(),
    idempotencyKey: 'idemp-key-test-999',
  };

  const mockJob: any = {
    id: 'bull-job-1',
    data: mockJobData,
    attemptsMade: 0,
  };

  beforeEach(() => {
    vi.restoreAllMocks();
  });

  it('sends email on first attempt and marks status SENT', async () => {
    // 1. Mock DB returning SCHEDULED status
    vi.spyOn(prisma.scheduledEmail, 'findUnique').mockResolvedValue({
      id: mockEmailId,
      status: 'SCHEDULED',
    } as any);

    // 2. Mock atomic claim
    vi.spyOn(prisma.scheduledEmail, 'updateMany').mockResolvedValue({ count: 1 });

    // 3. Mock rate limiter allowed
    vi.spyOn(rateLimiterService, 'checkAndIncrement').mockResolvedValue({
      allowed: true,
      currentCount: 1,
      limit: 200,
      hourWindow: '2026-09-28-10',
    });

    // 4. Mock min delay
    vi.spyOn(minDelayService, 'enforceMinDelay').mockResolvedValue();

    // 5. Mock Ethereal SMTP send
    const sendMailSpy = vi.spyOn(etherealService, 'sendEmail').mockResolvedValue({
      success: true,
      messageId: '<test-message-1@ethereal.email>',
      previewUrl: 'https://ethereal.email/message/test-preview-url',
    });

    // 6. Mock DB update to SENT
    vi.spyOn(prisma.scheduledEmail, 'update').mockResolvedValue({} as any);
    vi.spyOn(prisma.scheduledEmail, 'count').mockResolvedValue(0);
    vi.spyOn(prisma.campaign, 'findUnique').mockResolvedValue({ hourlyLimit: 200 } as any);
    vi.spyOn(prisma.campaign, 'update').mockResolvedValue({} as any);
    vi.spyOn(elasticsearchService, 'indexEmail').mockResolvedValue();

    // Execute first time
    const result1 = await processEmailJob(mockJob);
    expect(result1.success).toBe(true);
    expect(sendMailSpy).toHaveBeenCalledTimes(1);
  });

  it('skips duplicate sending when job is processed a second time (ALREADY_SENT)', async () => {
    // Mock DB returning SENT status
    vi.spyOn(prisma.scheduledEmail, 'findUnique').mockResolvedValue({
      id: mockEmailId,
      status: 'SENT',
      sentAt: new Date(),
    } as any);

    const sendMailSpy = vi.spyOn(etherealService, 'sendEmail');

    // Execute second time with same email
    const result2 = await processEmailJob(mockJob);

    expect(result2.skipped).toBe(true);
    expect(result2.reason).toBe('ALREADY_SENT');
    // Ethereal sendEmail must NOT have been called!
    expect(sendMailSpy).not.toHaveBeenCalled();
  });

  it('skips processing if another worker concurrently claimed the record (CONCURRENT_CLAIM)', async () => {
    // Mock DB returning SCHEDULED status
    vi.spyOn(prisma.scheduledEmail, 'findUnique').mockResolvedValue({
      id: mockEmailId,
      status: 'SCHEDULED',
    } as any);

    // Mock atomic update claiming 0 rows (another worker won the race)
    vi.spyOn(prisma.scheduledEmail, 'updateMany').mockResolvedValue({ count: 0 });

    const sendMailSpy = vi.spyOn(etherealService, 'sendEmail');

    const result = await processEmailJob(mockJob);

    expect(result.skipped).toBe(true);
    expect(result.reason).toBe('CONCURRENT_CLAIM');
    expect(sendMailSpy).not.toHaveBeenCalled();
  });
});
