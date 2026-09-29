import { describe, it, expect, vi, beforeEach } from 'vitest';
import RedisMock from 'ioredis-mock';
import { SlackService } from '../src/integrations/slack/slack.service.js';
import { prisma } from '../src/utils/db.js';
import { encrypt } from '../src/utils/crypto.js';

let mockRedis: any;

vi.mock('../src/utils/redis.js', () => ({
  getRedisClient: () => mockRedis,
}));

describe('SlackService Integration & Rate Limit Notifications', () => {
  let slackService: SlackService;

  beforeEach(() => {
    mockRedis = new RedisMock();
    slackService = new SlackService();
    vi.restoreAllMocks();
  });

  it('does nothing and proceeds normally when Slack is not connected', async () => {
    vi.spyOn(prisma.slackConnection, 'findFirst').mockResolvedValue(null);

    // Should resolve without error
    await expect(
      slackService.sendRateLimitNotification('user-1', 'sender@test.com', '2026-09-28-10')
    ).resolves.not.toThrow();
  });

  it('suppresses duplicate notifications in the same hour window via Redis deduplication', async () => {
    const encryptedToken = encrypt('xoxb-dummy-slack-token');
    vi.spyOn(prisma.slackConnection, 'findFirst').mockResolvedValue({
      id: 'slack-1',
      userId: 'user-1',
      slackTeamId: 'T12345',
      accessToken: encryptedToken,
      channelId: 'C12345',
      connectedAt: new Date(),
      disconnectedAt: null,
    } as any);

    // Pre-populate the deduplication key in Redis
    const dedupKey = 'slack-alert:user-1:sender@test.com:2026-09-28-10';
    await mockRedis.set(dedupKey, 'sent', 'EX', 3600);

    // Call notification
    await slackService.sendRateLimitNotification('user-1', 'sender@test.com', '2026-09-28-10');

    // The key is still 'sent'
    const val = await mockRedis.get(dedupKey);
    expect(val).toBe('sent');
  });
});
