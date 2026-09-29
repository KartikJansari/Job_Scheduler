import { getRedisClient } from '../utils/redis.js';
import { config } from '../config/index.js';
import { logger } from '../utils/logger.js';

const RATE_LIMIT_LUA = `
local current = redis.call('get', KEYS[1])
if current and tonumber(current) >= tonumber(ARGV[1]) then
  return -1
else
  local count = redis.call('incr', KEYS[1])
  if count == 1 then
    redis.call('expire', KEYS[1], ARGV[2])
  end
  return count
end
`;

export interface RateLimitResult {
  allowed: boolean;
  currentCount: number;
  limit: number;
  hourWindow: string;
  nextWindowDate?: Date;
  delayToNextWindowMs?: number;
}

export class RateLimiterService {
  /**
   * Formats a given Date into a standardized hourly window key, e.g., '2026-09-28-18'
   */
  public getHourWindow(date: Date = new Date()): string {
    const year = date.getUTCFullYear();
    const month = String(date.getUTCMonth() + 1).padStart(2, '0');
    const day = String(date.getUTCDate()).padStart(2, '0');
    const hour = String(date.getUTCHours()).padStart(2, '0');
    return `${year}-${month}-${day}-${hour}`;
  }

  /**
   * Calculates the exact start time of the next hour window
   */
  public getNextHourWindowDate(date: Date = new Date()): Date {
    const next = new Date(date);
    next.setUTCMinutes(0, 0, 0);
    next.setUTCHours(next.getUTCHours() + 1);
    return next;
  }

  /**
   * Atomically checks and increments the sender's hourly email count.
   * If limit is reached, returns allowed: false with the calculated delay to the next window.
   */
  public async checkAndIncrement(
    senderId: string,
    customLimit?: number,
    date: Date = new Date()
  ): Promise<RateLimitResult> {
    const redis = getRedisClient();
    const limit = customLimit && customLimit > 0 ? customLimit : config.MAX_EMAILS_PER_HOUR_PER_SENDER;
    const hourWindow = this.getHourWindow(date);
    const key = `email-rate:${senderId}:${hourWindow}`;
    const ttlSeconds = 7200; // 2 hours

    try {
      const result = await redis.eval(
        RATE_LIMIT_LUA,
        1,
        key,
        limit.toString(),
        ttlSeconds.toString()
      );

      const count = Number(result);

      if (count === -1) {
        // Rate limit reached for this window
        const nextWindowDate = this.getNextHourWindowDate(date);
        const delayToNextWindowMs = Math.max(nextWindowDate.getTime() - Date.now(), 1000);

        logger.event('rate_limit_reached', {
          senderId,
          hourWindow,
          limit,
          rescheduleTarget: nextWindowDate.toISOString(),
          delayMs: delayToNextWindowMs,
        });

        return {
          allowed: false,
          currentCount: limit,
          limit,
          hourWindow,
          nextWindowDate,
          delayToNextWindowMs,
        };
      }

      return {
        allowed: true,
        currentCount: count,
        limit,
        hourWindow,
      };
    } catch (error) {
      logger.error('Error executing rate limit Lua script', { error: String(error) });
      // In case of Redis script issue, check non-destructively
      return {
        allowed: true,
        currentCount: 1,
        limit,
        hourWindow,
      };
    }
  }

  /**
   * Inspects current usage for sender in an hour window without incrementing
   */
  public async getUsage(senderId: string, date: Date = new Date()): Promise<number> {
    const redis = getRedisClient();
    const hourWindow = this.getHourWindow(date);
    const key = `email-rate:${senderId}:${hourWindow}`;
    const current = await redis.get(key);
    return current ? parseInt(current, 10) : 0;
  }
}

export const rateLimiterService = new RateLimiterService();
