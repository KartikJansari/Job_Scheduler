import { Request, Response } from 'express';
import { slackService } from '../integrations/slack/slack.service.js';
import { config } from '../config/index.js';
import { logger } from '../utils/logger.js';

export class SlackController {
  public async initiateConnect(req: Request, res: Response): Promise<void> {
    const userId = req.user!.id;

    try {
      const state = Buffer.from(JSON.stringify({ userId, nonce: Math.random().toString(36) })).toString('base64');
      const url = slackService.getAuthorizationUrl(state);
      res.redirect(url);
    } catch (error: any) {
      logger.error('Slack OAuth URL error', { error: error.message });
      res.status(400).json({
        success: false,
        error: error.message || 'Slack integration is not configured.',
      });
    }
  }

  public async handleCallback(req: Request, res: Response): Promise<void> {
    const { code, state, error } = req.query;

    if (error) {
      logger.warn('Slack authorization declined', { error });
      res.redirect(`${config.FRONTEND_URL}/dashboard?slack_error=${encodeURIComponent(String(error))}`);
      return;
    }

    if (!code || !state) {
      res.redirect(`${config.FRONTEND_URL}/dashboard?slack_error=missing_parameters`);
      return;
    }

    try {
      const decodedState = JSON.parse(Buffer.from(String(state), 'base64').toString('utf8'));
      const userId = decodedState.userId;

      if (!userId) {
        throw new Error('Invalid state in Slack callback');
      }

      const tokenData = await slackService.exchangeCodeForToken(String(code));
      await slackService.saveConnection(userId, tokenData);

      res.redirect(`${config.FRONTEND_URL}/dashboard?slack=connected`);
    } catch (err: any) {
      logger.error('Slack OAuth callback failed', { error: err.message });
      res.redirect(`${config.FRONTEND_URL}/dashboard?slack_error=connection_failed`);
    }
  }

  public async getStatus(req: Request, res: Response): Promise<void> {
    const userId = req.user!.id;
    const status = await slackService.getStatus(userId);

    res.json({
      success: true,
      data: status,
    });
  }

  public async disconnect(req: Request, res: Response): Promise<void> {
    const userId = req.user!.id;
    await slackService.disconnect(userId);

    res.json({
      success: true,
      message: 'Slack disconnected successfully.',
    });
  }
}

export const slackController = new SlackController();
