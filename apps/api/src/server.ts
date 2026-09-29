import { createApp } from './app.js';
import { config } from './config/index.js';
import { logger } from './utils/logger.js';
import { elasticsearchService } from './integrations/elasticsearch/elasticsearch.service.js';
import { startEmailWorker } from './workers/email.worker.js';
import { prisma } from './utils/db.js';

async function bootstrap() {
  const app = createApp();

  // 1. Initialize Elasticsearch index (non-blocking)
  elasticsearchService.initializeIndex().catch((err: any) => {
    logger.warn('Initial Elasticsearch index check failed, continuing...', { error: err.message });
  });

  // 2. Start BullMQ background worker
  const worker = startEmailWorker();

  // 3. Start Express server
  const server = app.listen(config.PORT, () => {
    logger.info(`🚀 ReachInbox API server running on port ${config.PORT}`);
    logger.info(`📊 Bull Board queues available at http://localhost:${config.PORT}/admin/queues`);
    logger.info(`🔍 Elasticsearch service configured at ${config.ELASTICSEARCH_URL}`);
  });

  // Graceful shutdown handling
  const shutdown = async (signal: string) => {
    logger.info(`Received ${signal}, shutting down gracefully...`);
    server.close(async () => {
      logger.info('HTTP server closed');
      await worker.close();
      logger.info('BullMQ worker closed');
      await prisma.$disconnect();
      logger.info('Database disconnected');
      process.exit(0);
    });
  };

  process.on('SIGTERM', () => shutdown('SIGTERM'));
  process.on('SIGINT', () => shutdown('SIGINT'));
}

process.on('uncaughtException', (err: any) => {
  logger.warn('Uncaught exception intercepted to maintain server resilience', { error: err?.message || String(err) });
});

process.on('unhandledRejection', (reason: any) => {
  logger.warn('Unhandled rejection intercepted to maintain server resilience', { error: reason?.message || String(reason) });
});

bootstrap().catch((error) => {
  logger.error('Fatal error during application startup', { error: String(error) });
  process.exit(1);
});
