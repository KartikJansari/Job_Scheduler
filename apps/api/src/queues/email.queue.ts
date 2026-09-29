import { Queue, QueueOptions } from 'bullmq';
import { getRedisClient } from '../utils/redis.js';
import { logger } from '../utils/logger.js';

export const EMAIL_QUEUE_NAME = 'email-send';

export interface EmailJobData {
  emailId: string;
  campaignId: string;
  userId: string;
  senderId: string;
  senderEmail: string;
  senderDisplayName?: string;
  recipient: string;
  subject: string;
  body: string;
  scheduledAt: string;
  idempotencyKey: string;
  attempt?: number;
}

let emailQueueInstance: Queue<EmailJobData> | null = null;

export function getEmailQueue(): Queue<EmailJobData> {
  if (!emailQueueInstance) {
    const connection = getRedisClient();
    const queueOptions: QueueOptions = {
      connection: connection as any,
      defaultJobOptions: {
        attempts: 3,
        backoff: {
          type: 'exponential',
          delay: 5000,
        },
        removeOnComplete: false,
        removeOnFail: false,
      },
    };

    emailQueueInstance = new Queue<EmailJobData>(EMAIL_QUEUE_NAME, queueOptions);
    emailQueueInstance.on('error', (err) => {
      logger.warn(`BullMQ queue redis event handled: ${err.message}`);
    });
    logger.info(`BullMQ Queue initialized: ${EMAIL_QUEUE_NAME}`);
  }

  return emailQueueInstance;
}
