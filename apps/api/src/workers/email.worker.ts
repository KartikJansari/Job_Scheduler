import { Worker, Job } from 'bullmq';
import { EMAIL_QUEUE_NAME, EmailJobData, getEmailQueue } from '../queues/email.queue.js';
import { getRedisClient } from '../utils/redis.js';
import { config } from '../config/index.js';
import { logger } from '../utils/logger.js';
import { prisma } from '../utils/db.js';
import { rateLimiterService } from '../services/rate-limiter.service.js';
import { minDelayService } from '../services/min-delay.service.js';
import { etherealService } from '../integrations/smtp/ethereal.service.js';
import { elasticsearchService } from '../integrations/elasticsearch/elasticsearch.service.js';
import { slackService } from '../integrations/slack/slack.service.js';

let emailWorkerInstance: Worker<EmailJobData> | null = null;

export async function processEmailJob(job: Job<EmailJobData>): Promise<any> {
  const { emailId, senderId, senderEmail, senderDisplayName, recipient, subject, body, userId, campaignId, scheduledAt, idempotencyKey } = job.data;

  logger.event('email_processing', {
    emailId,
    bullJobId: job.id,
    attempt: job.attemptsMade,
    recipient,
  });

  // 1. Fetch current email record to verify idempotency & status
  const currentEmail = await prisma.scheduledEmail.findUnique({
    where: { id: emailId },
  });

  if (!currentEmail) {
    logger.warn('Email record not found in database', { emailId });
    return { skipped: true, reason: 'RECORD_NOT_FOUND' };
  }

  // Idempotency check: if already marked SENT, do not send again
  if (currentEmail.status === 'SENT') {
    logger.info('Email already sent, skipping duplicate processing', { emailId, idempotencyKey });
    return { skipped: true, reason: 'ALREADY_SENT' };
  }

  // 2. Atomic state transition to claim PROCESSING status
  // Prevents multiple concurrent workers from claiming the same email
  const claimResult = await prisma.scheduledEmail.updateMany({
    where: {
      id: emailId,
      status: { in: ['SCHEDULED', 'RESCHEDULED', 'FAILED'] },
    },
    data: {
      status: 'PROCESSING',
      attemptCount: { increment: 1 },
    },
  });

  if (claimResult.count === 0 && currentEmail.status !== 'PROCESSING') {
    logger.warn('Could not claim email for processing (already claimed or terminal state)', {
      emailId,
      status: currentEmail.status,
    });
    return { skipped: true, reason: 'CONCURRENT_CLAIM' };
  }

  // 3. Redis-backed Atomic Hourly Rate Limiting
  const campaign = await prisma.campaign.findUnique({
    where: { id: campaignId },
  });
  const hourlyLimit = campaign?.hourlyLimit || config.MAX_EMAILS_PER_HOUR_PER_SENDER;

  const rateCheck = await rateLimiterService.checkAndIncrement(senderId, hourlyLimit);

  if (!rateCheck.allowed && rateCheck.nextWindowDate && rateCheck.delayToNextWindowMs) {
    // Sender reached hourly limit!
    // DO NOT drop or permanently fail. Reschedule to next hour window!
    logger.event('email_rescheduled', {
      emailId,
      senderId,
      nextWindow: rateCheck.nextWindowDate.toISOString(),
      delayMs: rateCheck.delayToNextWindowMs,
    });

    // Update database state
    await prisma.scheduledEmail.update({
      where: { id: emailId },
      data: {
        status: 'RESCHEDULED',
        scheduledAt: rateCheck.nextWindowDate,
      },
    });

    // Notify Slack if connected (with deduplication)
    await slackService.sendRateLimitNotification(userId, senderEmail, rateCheck.hourWindow);

    // Reschedule in BullMQ with computed delay to next window
    const queue = getEmailQueue();
    const rescheduledJobId = `rescheduled-${emailId}-${rateCheck.hourWindow}`;

    await queue.add(
      'send-email',
      {
        ...job.data,
        scheduledAt: rateCheck.nextWindowDate.toISOString(),
      },
      {
        delay: rateCheck.delayToNextWindowMs,
        jobId: rescheduledJobId,
      }
    );

    return {
      rescheduled: true,
      nextWindow: rateCheck.nextWindowDate,
    };
  }

  // 4. Enforce distributed minimum delay between dispatches
  await minDelayService.enforceMinDelay(senderId, config.MIN_EMAIL_DELAY_MS);

  // 5. Send Email via Ethereal SMTP
  try {
    const sendResult = await etherealService.sendEmail({
      from: senderEmail,
      displayName: senderDisplayName,
      to: recipient,
      subject,
      body,
    });

    const sentAt = new Date();

    // 6. Update database record to SENT
    await prisma.scheduledEmail.update({
      where: { id: emailId },
      data: {
        status: 'SENT',
        sentAt,
        previewUrl: sendResult.previewUrl,
        failedAt: null,
        failureReason: null,
      },
    });

    // Check if campaign is completed
    const pendingCount = await prisma.scheduledEmail.count({
      where: {
        campaignId,
        status: { in: ['SCHEDULED', 'PROCESSING', 'RESCHEDULED'] },
      },
    });

    if (pendingCount === 0) {
      await prisma.campaign.update({
        where: { id: campaignId },
        data: { status: 'COMPLETED' },
      });
    }

    // 7. Index in Elasticsearch
    await elasticsearchService.indexEmail({
      id: emailId,
      recipient,
      sender: senderEmail,
      subject,
      body,
      status: 'SENT',
      scheduledAt,
      sentAt: sentAt.toISOString(),
      campaignId,
      userId,
      previewUrl: sendResult.previewUrl,
    });

    logger.event('email_sent', {
      emailId,
      recipient,
      messageId: sendResult.messageId,
      previewUrl: sendResult.previewUrl,
    });

    return {
      success: true,
      messageId: sendResult.messageId,
      previewUrl: sendResult.previewUrl,
    };
  } catch (error: any) {
    const errorMessage = error?.message || 'Unknown SMTP error';
    logger.event('email_failed', {
      emailId,
      recipient,
      error: errorMessage,
      attempt: job.attemptsMade,
    });

    await prisma.scheduledEmail.update({
      where: { id: emailId },
      data: {
        status: 'FAILED',
        failedAt: new Date(),
        failureReason: errorMessage,
      },
    });

    // Re-throw so BullMQ triggers retry backoff if attempts remain
    throw error;
  }
}

export function startEmailWorker(): Worker<EmailJobData> {
  if (!emailWorkerInstance) {
    const connection = getRedisClient();

    emailWorkerInstance = new Worker<EmailJobData>(
      EMAIL_QUEUE_NAME,
      async (job) => {
        return processEmailJob(job);
      },
      {
        connection: connection as any,
        concurrency: config.WORKER_CONCURRENCY,
      }
    );

    emailWorkerInstance.on('completed', (job) => {
      logger.debug(`Job ${job.id} completed successfully`);
    });

    emailWorkerInstance.on('failed', (job, err) => {
      logger.error(`Job ${job?.id} failed with error: ${err.message}`);
    });

    emailWorkerInstance.on('error', (err) => {
      logger.warn(`BullMQ worker redis event handled: ${err.message}`);
    });

    logger.info(`Email BullMQ Worker started with concurrency: ${config.WORKER_CONCURRENCY}`);
  }

  return emailWorkerInstance;
}
