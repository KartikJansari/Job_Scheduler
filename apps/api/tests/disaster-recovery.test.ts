import { describe, it, expect } from 'vitest';
import { Queue, Worker } from 'bullmq';
import { getRedisClient } from '../src/utils/redis.js';

describe('Phase 7: Disaster Recovery & Server Restart Survival', () => {
  it('preserves BullMQ delayed jobs across server crashes and reboot', async () => {
    const redis = getRedisClient();
    const queueName = 'disaster-recovery-test-queue';
    const queue = new Queue(queueName, { connection: redis as any });

    // Clean queue before test
    await queue.obliterate({ force: true });

    const targetDelayMs = 3000; // 3 seconds in future
    const t0 = Date.now();

    const job = await queue.add(
      'send-email',
      {
        emailId: 'recovery-email-999',
        recipient: 'investor@reachinbox.ai',
        subject: 'Critical Q3 Board Report',
      },
      {
        delay: targetDelayMs,
        jobId: 'recovery-email-999',
      }
    );

    const initialState = await job.getState();
    expect(initialState).toBe('delayed');

    // Step 2: Start Worker 1 (Server Instance 1)
    let processedByWorker1 = false;
    const worker1 = new Worker(
      queueName,
      async () => {
        processedByWorker1 = true;
        return { success: true };
      },
      { connection: redis as any }
    );

    // Step 3: Simulate Server 1 Crash after 1 second (well before target time)
    await new Promise((r) => setTimeout(r, 1000));
    await worker1.close(true); // Abrupt worker kill

    // Step 4: Verify Redis persistence during server downtime
    await new Promise((r) => setTimeout(r, 800));
    const jobDuringDowntime = await queue.getJob(job.id!);
    const stateDuringDowntime = await jobDuringDowntime?.getState();
    expect(stateDuringDowntime).toBe('delayed');

    // Step 5: Server Reboots (Server Instance 2 starts up)
    let processedByWorker2 = false;
    let deliveryTimestamp = 0;

    const worker2 = new Worker(
      queueName,
      async (j) => {
        processedByWorker2 = true;
        deliveryTimestamp = Date.now();
        return {
          delivered: true,
          recipient: j.data.recipient,
          deliveredAt: new Date(deliveryTimestamp).toISOString(),
        };
      },
      { connection: redis as any }
    );

    // Wait for job completion
    await new Promise<void>((resolve, reject) => {
      const timeout = setTimeout(() => {
        reject(new Error('Timeout: Job was not delivered on schedule'));
      }, 8000);

      worker2.on('completed', () => {
        clearTimeout(timeout);
        resolve();
      });
    });

    const finalJob = await queue.getJob(job.id!);
    const finalState = await finalJob?.getState();

    expect(processedByWorker1).toBe(false);
    expect(processedByWorker2).toBe(true);
    expect(finalState).toBe('completed');
    expect(deliveryTimestamp - t0).toBeGreaterThanOrEqual(targetDelayMs - 200);

    // Cleanup
    await worker2.close();
    await queue.obliterate({ force: true });
    await queue.close();
  }, 12000);
});
