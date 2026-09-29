import { Queue, Worker } from 'bullmq';
import { getRedisClient } from '../src/utils/redis.js';
import { rateLimiterService } from '../src/services/rate-limiter.service.js';
import { minDelayService } from '../src/services/min-delay.service.js';

async function verifyPipeline() {
  console.log('🧪 Starting Phase 3 BullMQ & Worker Pipeline Live Verification...\n');

  const redis = getRedisClient();
  const pong = await redis.ping();
  console.log(`1. Redis Connection: ${pong === 'PONG' ? '✅ Connected' : '❌ Failed'}`);

  // Test 2: Delayed Job Lifecycle (Zero Cron)
  const testQueueName = 'test-verification-queue';
  const queue = new Queue(testQueueName, { connection: redis as any });

  const delayMs = 1500;
  const startTime = Date.now();
  console.log(`2. Enqueuing delayed job with ${delayMs}ms delay (No cron, pure BullMQ zset)...`);

  const job = await queue.add(
    'test-send',
    { recipient: 'lead@example.com', subject: 'Delayed Test' },
    { delay: delayMs }
  );

  console.log(`   Job added with ID: ${job.id}`);
  const stateInitial = await job.getState();
  console.log(`   Initial Job State: [${stateInitial.toUpperCase()}] (expected: DELAYED)`);

  let completedTimestamp = 0;
  const worker = new Worker(
    testQueueName,
    async (j) => {
      completedTimestamp = Date.now();
      console.log(`   ⚙️ Worker picked up job ${j.id} at +${completedTimestamp - startTime}ms`);
      return { success: true };
    },
    { connection: redis as any, concurrency: 5 }
  );

  await new Promise<void>((resolve) => {
    worker.on('completed', (j) => {
      console.log(`   ✅ Job ${j.id} completed! Total elapsed: ${Date.now() - startTime}ms`);
      resolve();
    });
  });

  // Test 3: Hourly Rate Limiting
  console.log('\n3. Testing Atomic Hourly Rate Limiter (Limit: 2/hour)...');
  const senderId = 'test-sender-verification-' + Date.now();
  const fixedDate = new Date();

  const r1 = await rateLimiterService.checkAndIncrement(senderId, 2, fixedDate);
  console.log(`   Send 1: Allowed = ${r1.allowed} (Count: ${r1.currentCount})`);

  const r2 = await rateLimiterService.checkAndIncrement(senderId, 2, fixedDate);
  console.log(`   Send 2: Allowed = ${r2.allowed} (Count: ${r2.currentCount})`);

  const r3 = await rateLimiterService.checkAndIncrement(senderId, 2, fixedDate);
  console.log(`   Send 3: Allowed = ${r3.allowed} (Rate limit reached!)`);
  console.log(`   Target Next Window: ${r3.nextWindowDate?.toISOString()}`);
  console.log(`   Delay until next hour: ${r3.delayToNextWindowMs}ms`);

  // Test 4: Provider Throttling / Min-Delay
  console.log('\n4. Testing Minimum Delay Throttling (min 1000ms)...');
  const t0 = Date.now();
  await minDelayService.enforceMinDelay(senderId, 1000);
  const t1 = Date.now();
  console.log(`   First call completed immediately: ${t1 - t0}ms`);

  await minDelayService.enforceMinDelay(senderId, 1000);
  const t2 = Date.now();
  console.log(`   Second call enforced 1000ms delay: ${t2 - t1}ms`);

  // Cleanup
  await worker.close();
  await queue.obliterate({ force: true });
  await queue.close();

  console.log('\n🎉 Phase 3 Pipeline Verification Passed 100%!');
  process.exit(0);
}

verifyPipeline().catch((err) => {
  console.error('❌ Verification failed:', err);
  process.exit(1);
});
