import { getRedisClient } from '../utils/redis.js';
import { config } from '../config/index.js';
import { logger } from '../utils/logger.js';

export class MinDelayService {
  /**
   * Enforces minimum configured delay between consecutive email dispatches.
   * Atomically reserves a send timestamp in Redis and awaits the remaining time if necessary.
   */
  public async enforceMinDelay(senderId: string, minDelayMs = config.MIN_EMAIL_DELAY_MS): Promise<void> {
    if (minDelayMs <= 0) return;

    const redis = getRedisClient();
    const key = `email-delay:last-send:${senderId}`;
    const now = Date.now();

    // Use Redis Lua script to atomically read and update the reserved send timestamp
    const lua = `
      local last = redis.call('get', KEYS[1])
      local now = tonumber(ARGV[1])
      local minDelay = tonumber(ARGV[2])
      local scheduledSend = now

      if last then
        local lastTime = tonumber(last)
        if lastTime + minDelay > now then
          scheduledSend = lastTime + minDelay
        end
      end

      redis.call('set', KEYS[1], tostring(scheduledSend), 'PX', minDelay * 5)
      return tostring(scheduledSend)
    `;

    try {
      const scheduledTimeStr = (await redis.eval(lua, 1, key, now.toString(), minDelayMs.toString())) as string;
      const scheduledTime = parseInt(scheduledTimeStr, 10);
      const waitMs = scheduledTime - now;

      if (waitMs > 0) {
        logger.debug('Enforcing minimum delay before email dispatch', {
          senderId,
          waitMs,
          minDelayMs,
        });
        await new Promise((resolve) => setTimeout(resolve, waitMs));
      }
    } catch (error) {
      logger.warn('Failed to coordinate distributed min delay, falling back to local wait', {
        error: String(error),
      });
      await new Promise((resolve) => setTimeout(resolve, Math.min(minDelayMs, 1000)));
    }
  }
}

export const minDelayService = new MinDelayService();
