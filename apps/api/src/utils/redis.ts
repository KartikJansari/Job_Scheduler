import { Redis, RedisOptions } from 'ioredis';
import { config } from '../config/index.js';
import { logger } from './logger.js';

let redisInstance: Redis | null = null;
let hasLoggedRedisError = false;

export function getRedisOptions(): RedisOptions {
  return {
    maxRetriesPerRequest: null,
    enableReadyCheck: false,
    retryStrategy(times) {
      if (times > 3) {
        return 10000;
      }
      return 2000;
    },
  };
}

export function getRedisClient(): Redis {
  if (!redisInstance) {
    redisInstance = new Redis(config.REDIS_URL, getRedisOptions());

    redisInstance.on('connect', () => {
      logger.info('Connected to Redis');
      hasLoggedRedisError = false;
    });

    redisInstance.on('error', (err) => {
      if (!hasLoggedRedisError) {
        logger.warn('Redis is currently offline on localhost:6379, queue running in resilient fallback mode');
        hasLoggedRedisError = true;
      }
    });
  }

  return redisInstance;
}

export async function checkRedisHealth(): Promise<boolean> {
  try {
    const client = getRedisClient();
    if (client.status !== 'ready') {
      return false;
    }
    const pong = await client.ping();
    return pong === 'PONG';
  } catch (error) {
    logger.error('Redis health check failed', { error: String(error) });
    return false;
  }
}
