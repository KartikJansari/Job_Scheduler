import { describe, it, expect, beforeEach, vi } from 'vitest';
import RedisMock from 'ioredis-mock';
import { RateLimiterService } from '../src/services/rate-limiter.service.js';

let mockRedis: any;

vi.mock('../src/utils/redis.js', () => ({
  getRedisClient: () => mockRedis,
}));

describe('RateLimiterService (Redis-backed Hourly Rate Limiting)', () => {
  let rateLimiter: RateLimiterService;

  beforeEach(() => {
    mockRedis = new RedisMock();
    rateLimiter = new RateLimiterService();
  });

  it('correctly calculates standardized hour windows', () => {
    const fixedDate = new Date('2026-09-28T14:25:30.000Z');
    const window = rateLimiter.getHourWindow(fixedDate);
    expect(window).toBe('2026-09-28-14');
  });

  it('correctly calculates the exact start of the next hour window', () => {
    const fixedDate = new Date('2026-09-28T14:25:30.000Z');
    const nextWindow = rateLimiter.getNextHourWindowDate(fixedDate);
    expect(nextWindow.toISOString()).toBe('2026-09-28T15:00:00.000Z');
  });

  it('enforces limit 2: allows first 2 sends in current hour and reschedules remaining', async () => {
    const senderId = 'test-sender-1';
    const limit = 2;
    const testDate = new Date('2026-09-28T10:15:00.000Z');

    // First send -> Allowed (count 1)
    const res1 = await rateLimiter.checkAndIncrement(senderId, limit, testDate);
    expect(res1.allowed).toBe(true);
    expect(res1.currentCount).toBe(1);

    // Second send -> Allowed (count 2)
    const res2 = await rateLimiter.checkAndIncrement(senderId, limit, testDate);
    expect(res2.allowed).toBe(true);
    expect(res2.currentCount).toBe(2);

    // Third send -> Exceeds limit -> Denied & Rescheduled to next hour!
    const res3 = await rateLimiter.checkAndIncrement(senderId, limit, testDate);
    expect(res3.allowed).toBe(false);
    expect(res3.nextWindowDate).toBeDefined();
    expect(res3.nextWindowDate?.toISOString()).toBe('2026-09-28T11:00:00.000Z');
    expect(res3.delayToNextWindowMs).toBeGreaterThan(0);

    // Fourth send -> Also Denied & Rescheduled
    const res4 = await rateLimiter.checkAndIncrement(senderId, limit, testDate);
    expect(res4.allowed).toBe(false);
    expect(res4.nextWindowDate?.toISOString()).toBe('2026-09-28T11:00:00.000Z');
  });

  it('resets for next hour window automatically', async () => {
    const senderId = 'test-sender-2';
    const limit = 2;
    const hour1 = new Date('2026-09-28T10:00:00.000Z');
    const hour2 = new Date('2026-09-28T11:00:00.000Z');

    // Fill hour 1
    await rateLimiter.checkAndIncrement(senderId, limit, hour1);
    await rateLimiter.checkAndIncrement(senderId, limit, hour1);
    const blockedHour1 = await rateLimiter.checkAndIncrement(senderId, limit, hour1);
    expect(blockedHour1.allowed).toBe(false);

    // In hour 2, sender has a fresh hourly quota
    const allowedHour2 = await rateLimiter.checkAndIncrement(senderId, limit, hour2);
    expect(allowedHour2.allowed).toBe(true);
    expect(allowedHour2.currentCount).toBe(1);
  });
});
