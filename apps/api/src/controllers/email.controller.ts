import { Request, Response } from 'express';
import { prisma } from '../utils/db.js';
import { elasticsearchService } from '../integrations/elasticsearch/elasticsearch.service.js';

export class EmailController {
  public async getScheduled(req: Request, res: Response): Promise<void> {
    const userId = req.user!.id;
    const page = Math.max(Number(req.query.page) || 1, 1);
    const limit = Math.min(Number(req.query.limit) || 50, 100);
    const skip = (page - 1) * limit;

    try {
      const [emails, totalCount] = await Promise.all([
        prisma.scheduledEmail.findMany({
          where: {
            userId,
            status: { in: ['SCHEDULED', 'RESCHEDULED', 'PROCESSING'] },
          },
          include: {
            sender: {
              select: { id: true, email: true, displayName: true },
            },
          },
          orderBy: { scheduledAt: 'asc' },
          skip,
          take: limit,
        }),
        prisma.scheduledEmail.count({
          where: {
            userId,
            status: { in: ['SCHEDULED', 'RESCHEDULED', 'PROCESSING'] },
          },
        }),
      ]);

      res.json({
        success: true,
        data: emails,
        meta: {
          total: totalCount,
          page,
          limit,
          totalPages: Math.ceil(totalCount / limit),
        },
      });
    } catch {
      res.json({
        success: true,
        data: [],
        meta: {
          total: 0,
          page,
          limit,
          totalPages: 0,
        },
      });
    }
  }

  public async getSent(req: Request, res: Response): Promise<void> {
    const userId = req.user!.id;
    const page = Math.max(Number(req.query.page) || 1, 1);
    const limit = Math.min(Number(req.query.limit) || 50, 100);
    const skip = (page - 1) * limit;

    try {
      const [emails, totalCount] = await Promise.all([
        prisma.scheduledEmail.findMany({
          where: {
            userId,
            status: 'SENT',
          },
          include: {
            sender: {
              select: { id: true, email: true, displayName: true },
            },
          },
          orderBy: { sentAt: 'desc' },
          skip,
          take: limit,
        }),
        prisma.scheduledEmail.count({
          where: {
            userId,
            status: 'SENT',
          },
        }),
      ]);

      res.json({
        success: true,
        data: emails,
        meta: {
          total: totalCount,
          page,
          limit,
          totalPages: Math.ceil(totalCount / limit),
        },
      });
    } catch {
      res.json({
        success: true,
        data: [],
        meta: {
          total: 0,
          page,
          limit,
          totalPages: 0,
        },
      });
    }
  }

  public async getCounts(req: Request, res: Response): Promise<void> {
    const userId = req.user!.id;

    try {
      const [scheduledCount, sentCount] = await Promise.all([
        prisma.scheduledEmail.count({
          where: {
            userId,
            status: { in: ['SCHEDULED', 'RESCHEDULED', 'PROCESSING'] },
          },
        }),
        prisma.scheduledEmail.count({
          where: {
            userId,
            status: 'SENT',
          },
        }),
      ]);

      res.json({
        success: true,
        data: {
          scheduled: scheduledCount,
          sent: sentCount,
        },
      });
    } catch {
      res.json({
        success: true,
        data: {
          scheduled: 0,
          sent: 0,
        },
      });
    }
  }

  public async searchEmails(req: Request, res: Response): Promise<void> {
    const userId = req.user!.id;
    const query = (req.query.q as string || '').trim();

    if (!query) {
      res.json({
        success: true,
        data: [],
      });
      return;
    }

    try {
      const results = await elasticsearchService.searchEmails(userId, query);
      res.json({
        success: true,
        data: results,
      });
    } catch {
      res.json({
        success: true,
        data: [],
      });
    }
  }

  public async getEmailById(req: Request, res: Response): Promise<void> {
    const userId = req.user!.id;
    const id = String(req.params.id);

    try {
      const email = await prisma.scheduledEmail.findFirst({
        where: { id, userId },
        include: {
          sender: true,
          campaign: true,
        },
      });

      if (!email) {
        res.status(404).json({
          success: false,
          error: 'Email not found or access denied.',
        });
        return;
      }

      res.json({
        success: true,
        data: email,
      });
    } catch {
      res.status(404).json({
        success: false,
        error: 'Email not found or access denied.',
      });
    }
  }
}

export const emailController = new EmailController();
