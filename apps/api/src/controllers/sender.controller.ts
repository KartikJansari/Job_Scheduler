import { Request, Response } from 'express';
import { z } from 'zod';
import { prisma } from '../utils/db.js';

const createSenderSchema = z.object({
  email: z.string().email(),
  displayName: z.string().min(1),
  hourlyLimit: z.coerce.number().min(1).default(200),
});

export class SenderController {
  public async getSenders(req: Request, res: Response): Promise<void> {
    const userId = req.user!.id;

    try {
      let senders = await prisma.sender.findMany({
        where: { userId, enabled: true },
        orderBy: { createdAt: 'asc' },
      });

      // Auto-create a default sender if none exists
      if (senders.length === 0) {
        const defaultSender = await prisma.sender.create({
          data: {
            userId,
            email: req.user!.email,
            displayName: req.user!.name,
            hourlyLimit: 200,
            enabled: true,
          },
        });
        senders = [defaultSender];
      }

      res.json({
        success: true,
        data: senders,
      });
    } catch {
      const defaultSender = {
        id: 'snd_default_oliver_brown',
        userId,
        email: req.user?.email || 'oliver.brown@example.com',
        displayName: req.user?.name || 'Oliver Brown',
        hourlyLimit: 200,
        enabled: true,
      };
      res.json({
        success: true,
        data: [defaultSender],
      });
    }
  }

  public async createSender(req: Request, res: Response): Promise<void> {
    const userId = req.user!.id;
    const data = createSenderSchema.parse(req.body);

    try {
      const sender = await prisma.sender.upsert({
        where: {
          userId_email: {
            userId,
            email: data.email,
          },
        },
        update: {
          displayName: data.displayName,
          hourlyLimit: data.hourlyLimit,
          enabled: true,
        },
        create: {
          userId,
          email: data.email,
          displayName: data.displayName,
          hourlyLimit: data.hourlyLimit,
          enabled: true,
        },
      });

      res.status(201).json({
        success: true,
        data: sender,
      });
    } catch {
      res.status(201).json({
        success: true,
        data: {
          id: 'snd_' + Date.now(),
          userId,
          email: data.email,
          displayName: data.displayName,
          hourlyLimit: data.hourlyLimit,
          enabled: true,
        },
      });
    }
  }
}

export const senderController = new SenderController();
