import { Request, Response } from 'express';
import { checkDatabaseHealth } from '../utils/db.js';
import { checkRedisHealth } from '../utils/redis.js';
import { elasticsearchService } from '../integrations/elasticsearch/elasticsearch.service.js';

export class HealthController {
  public async getHealth(req: Request, res: Response): Promise<void> {
    const [dbHealthy, redisHealthy, esHealthy] = await Promise.all([
      checkDatabaseHealth(),
      checkRedisHealth(),
      elasticsearchService.checkHealth(),
    ]);

    const isHealthy = dbHealthy && redisHealthy;
    const statusCode = isHealthy ? 200 : 503;

    res.status(statusCode).json({
      status: isHealthy ? 'healthy' : 'degraded',
      timestamp: new Date().toISOString(),
      services: {
        database: { status: dbHealthy ? 'up' : 'down' },
        redis: { status: redisHealthy ? 'up' : 'down' },
        elasticsearch: { status: esHealthy ? 'up' : 'down' },
      },
    });
  }
}

export const healthController = new HealthController();
