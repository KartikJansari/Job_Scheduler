import { Request, Response, NextFunction } from 'express';
import { z } from 'zod';
import { v4 as uuidv4 } from 'uuid';
import { prisma } from '../utils/db.js';
import { getEmailQueue } from '../queues/email.queue.js';
import { logger } from '../utils/logger.js';
import { config } from '../config/index.js';

const createCampaignSchema = z.object({
  senderId: z.string().min(1, 'Sender is required'),
  subject: z.string().min(1, 'Subject is required'),
  body: z.string().min(1, 'Email body is required'),
  recipients: z.array(z.string().min(1)).min(1, 'At least one recipient is required'),
  startTime: z.string().optional().nullable(),
  delayBetweenEmails: z.coerce.number().min(0).default(2), // in seconds
  hourlyLimit: z.coerce.number().min(0).transform((val) => (val <= 0 ? 200 : val)).default(200),
});

export class CampaignController {
  public async createCampaign(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const userId = req.user!.id;
      const data = createCampaignSchema.parse(req.body);

      // Verify sender belongs to user or resolve a valid sender from DB
      let sender = await prisma.sender.findFirst({
        where: { id: data.senderId, userId, enabled: true },
      });

      if (!sender) {
        sender = await prisma.sender.findFirst({
          where: { id: data.senderId, enabled: true },
        });
      }

      if (!sender) {
        sender = await prisma.sender.findFirst({
          where: { userId, enabled: true },
        });
      }

      if (!sender) {
        sender = await prisma.sender.findFirst({
          where: { enabled: true },
        });
      }

      if (!sender) {
        sender = await prisma.sender.create({
          data: {
            userId,
            email: req.user?.email || 'sender@reachinbox.ai',
            displayName: req.user?.name || 'Default Sender',
            hourlyLimit: 200,
            enabled: true,
          },
        });
      }

      // Deduplicate and filter recipients
      const uniqueRecipients = Array.from(
        new Set(
          data.recipients
            .map((r) => r.trim().toLowerCase())
            .filter((r) => r.includes('@'))
        )
      );

      if (uniqueRecipients.length === 0) {
        res.status(400).json({
          success: false,
          error: 'Please provide at least one valid recipient email.',
        });
        return;
      }

      let effectiveStartTime = new Date();
      if (data.startTime && data.startTime.trim()) {
        const parsedTime = new Date(data.startTime);
        if (!isNaN(parsedTime.getTime()) && parsedTime.getTime() > Date.now()) {
          effectiveStartTime = parsedTime;
        }
      }

    // 1. Create Campaign in PostgreSQL
    const campaign = await prisma.campaign.create({
      data: {
        userId,
        senderId: sender.id,
        subject: data.subject,
        body: data.body,
        startTime: effectiveStartTime,
        delayBetweenEmails: data.delayBetweenEmails,
        hourlyLimit: data.hourlyLimit || sender.hourlyLimit || config.MAX_EMAILS_PER_HOUR_PER_SENDER,
        status: 'SCHEDULED',
      },
    });

    logger.event('campaign_created', {
      campaignId: campaign.id,
      userId,
      recipientCount: uniqueRecipients.length,
      startTime: effectiveStartTime.toISOString(),
    });

    // 2. Compute schedules with spacing & hourly window batching
    const delayStepMs = Math.max(data.delayBetweenEmails * 1000, config.MIN_EMAIL_DELAY_MS);
    const hourlyLimit = campaign.hourlyLimit;
    const now = Date.now();

    const emailRecords: Array<{
      id: string;
      campaignId: string;
      userId: string;
      senderId: string;
      recipient: string;
      subject: string;
      body: string;
      scheduledAt: Date;
      status: 'SCHEDULED';
      idempotencyKey: string;
      delayMs: number;
    }> = [];

    let currentWindowStart = new Date(effectiveStartTime);
    let countInCurrentWindow = 0;

    for (let i = 0; i < uniqueRecipients.length; i++) {
      const recipient = uniqueRecipients[i];

      // If we exceeded the hourly limit for this window, bump to next hour window
      if (countInCurrentWindow >= hourlyLimit) {
        currentWindowStart = new Date(currentWindowStart);
        currentWindowStart.setUTCMinutes(0, 0, 0);
        currentWindowStart.setUTCHours(currentWindowStart.getUTCHours() + 1);
        countInCurrentWindow = 0;
      }

      const scheduledTimeMs = currentWindowStart.getTime() + countInCurrentWindow * delayStepMs;
      const scheduledAt = new Date(scheduledTimeMs);
      const delayMs = Math.max(scheduledTimeMs - now, 0);

      countInCurrentWindow++;

      const emailId = uuidv4();
      const idempotencyKey = `email_${campaign.id}_${recipient}_${i}_${emailId.substring(0, 8)}`;

      emailRecords.push({
        id: emailId,
        campaignId: campaign.id,
        userId,
        senderId: sender.id,
        recipient,
        subject: data.subject,
        body: data.body,
        scheduledAt,
        status: 'SCHEDULED',
        idempotencyKey,
        delayMs,
      });
    }

    // 3. Persist scheduled emails in PostgreSQL
    await prisma.scheduledEmail.createMany({
      data: emailRecords.map(({ delayMs, ...record }) => record),
    });

    // 4. Create BullMQ delayed jobs
    const queue = getEmailQueue();
    const bullJobPromises = emailRecords.map(async (record) => {
      const job = await queue.add(
        'send-email',
        {
          emailId: record.id,
          campaignId: campaign.id,
          userId,
          senderId: sender.id,
          senderEmail: sender.email,
          senderDisplayName: sender.displayName,
          recipient: record.recipient,
          subject: record.subject,
          body: record.body,
          scheduledAt: record.scheduledAt.toISOString(),
          idempotencyKey: record.idempotencyKey,
        },
        {
          delay: record.delayMs,
          jobId: `job_${record.id}`,
        }
      );

      logger.event('email_queued', {
        emailId: record.id,
        bullJobId: job.id,
        delayMs: record.delayMs,
        scheduledAt: record.scheduledAt.toISOString(),
      });

      return { emailId: record.id, bullJobId: job.id };
    });

    const createdJobs = await Promise.all(bullJobPromises);

    // 5. Update bullJobIds in database
    for (const { emailId, bullJobId } of createdJobs) {
      if (bullJobId) {
        await prisma.scheduledEmail.update({
          where: { id: emailId },
          data: { bullJobId },
        });
      }
    }

    res.status(201).json({
      success: true,
      data: {
        campaignId: campaign.id,
        scheduledCount: emailRecords.length,
        firstScheduledAt: emailRecords[0]?.scheduledAt,
        lastScheduledAt: emailRecords[emailRecords.length - 1]?.scheduledAt,
      },
    });
    } catch (error) {
      next(error);
    }
  }

  public async getCampaigns(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const userId = req.user!.id;

      const campaigns = await prisma.campaign.findMany({
        where: { userId },
        include: {
          sender: true,
          _count: {
            select: {
              scheduledEmails: true,
            },
          },
        },
        orderBy: { createdAt: 'desc' },
      });

      res.json({
        success: true,
        data: campaigns,
      });
    } catch (error) {
      next(error);
    }
  }
}

export const campaignController = new CampaignController();
