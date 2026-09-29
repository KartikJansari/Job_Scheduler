import { WebClient } from '@slack/web-api';
import { config } from '../../config/index.js';
import { logger } from '../../utils/logger.js';
import { prisma } from '../../utils/db.js';
import { encrypt, decrypt } from '../../utils/crypto.js';
import { getRedisClient } from '../../utils/redis.js';

export interface SlackOAuthResult {
  teamId: string;
  teamName?: string;
  accessToken: string;
  channelId?: string;
  channelName?: string;
}

export class SlackService {
  public isConfigured(): boolean {
    return Boolean(config.SLACK_CLIENT_ID && config.SLACK_CLIENT_SECRET);
  }

  public getAuthorizationUrl(state: string): string {
    if (!this.isConfigured()) {
      throw new Error(
        'Slack OAuth is not configured. Please supply SLACK_CLIENT_ID and SLACK_CLIENT_SECRET in .env'
      );
    }

    const scopes = ['chat:write', 'channels:read', 'groups:read', 'incoming-webhook'];
    const url = new URL('https://slack.com/oauth/v2/authorize');
    url.searchParams.set('client_id', config.SLACK_CLIENT_ID);
    url.searchParams.set('scope', scopes.join(','));
    url.searchParams.set('redirect_uri', config.SLACK_REDIRECT_URI);
    url.searchParams.set('state', state);

    return url.toString();
  }

  public async exchangeCodeForToken(code: string): Promise<SlackOAuthResult> {
    const response = await fetch('https://slack.com/api/oauth.v2.access', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/x-www-form-urlencoded',
      },
      body: new URLSearchParams({
        client_id: config.SLACK_CLIENT_ID,
        client_secret: config.SLACK_CLIENT_SECRET,
        code,
        redirect_uri: config.SLACK_REDIRECT_URI,
      }),
    });

    const data = (await response.json()) as any;

    if (!data.ok) {
      throw new Error(`Slack OAuth error: ${data.error || 'Unknown error'}`);
    }

    return {
      teamId: data.team?.id || 'unknown_team',
      teamName: data.team?.name,
      accessToken: data.access_token,
      channelId: data.incoming_webhook?.channel_id,
      channelName: data.incoming_webhook?.channel,
    };
  }

  public async saveConnection(userId: string, oauthData: SlackOAuthResult): Promise<void> {
    const encryptedToken = encrypt(oauthData.accessToken);

    await prisma.slackConnection.upsert({
      where: { userId },
      update: {
        slackTeamId: oauthData.teamId,
        teamName: oauthData.teamName,
        accessToken: encryptedToken,
        channelId: oauthData.channelId,
        channelName: oauthData.channelName,
        connectedAt: new Date(),
        disconnectedAt: null,
      },
      create: {
        userId,
        slackTeamId: oauthData.teamId,
        teamName: oauthData.teamName,
        accessToken: encryptedToken,
        channelId: oauthData.channelId,
        channelName: oauthData.channelName,
        connectedAt: new Date(),
      },
    });

    logger.info('Slack connected for user', { userId, teamId: oauthData.teamId });
  }

  public async disconnect(userId: string): Promise<void> {
    await prisma.slackConnection.updateMany({
      where: { userId, disconnectedAt: null },
      data: { disconnectedAt: new Date() },
    });
    logger.info('Slack disconnected for user', { userId });
  }

  public async getStatus(userId: string): Promise<{ connected: boolean; teamName?: string; channelName?: string }> {
    const connection = await prisma.slackConnection.findFirst({
      where: { userId, disconnectedAt: null },
    });

    if (!connection) {
      return { connected: false };
    }

    return {
      connected: true,
      teamName: connection.teamName || undefined,
      channelName: connection.channelName || undefined,
    };
  }

  public async sendRateLimitNotification(
    userId: string,
    senderEmail: string,
    hourWindow: string
  ): Promise<void> {
    try {
      // 1. Check if user has active Slack connection
      const connection = await prisma.slackConnection.findFirst({
        where: { userId, disconnectedAt: null },
      });

      if (!connection) {
        // If Slack is not connected: do nothing and continue normally
        return;
      }

      // 2. Prevent duplicate notification spam using Redis key for this sender + hourWindow
      const redis = getRedisClient();
      const dedupKey = `slack-alert:${connection.userId}:${senderEmail}:${hourWindow}`;
      const wasSet = await redis.set(dedupKey, 'sent', 'EX', 3600, 'NX');

      if (!wasSet) {
        logger.debug('Slack notification suppressed due to deduplication', {
          senderEmail,
          hourWindow,
        });
        return;
      }

      // 3. Decrypt token and send real message via Slack WebClient
      const token = decrypt(connection.accessToken);
      const slackClient = new WebClient(token);

      const messageText = `⚠️ Email rate limit reached for sender *${senderEmail}*. The hourly limit has been reached. Remaining queued emails will continue in the next available window.`;

      // If channel is known, use it; otherwise post to default conversation
      const targetChannel = connection.channelId || 'general';

      await slackClient.chat.postMessage({
        channel: targetChannel,
        text: messageText,
        blocks: [
          {
            type: 'header',
            text: {
              type: 'plain_text',
              text: '⚠️ ReachInbox Scheduler Rate Limit Alert',
              emoji: true,
            },
          },
          {
            type: 'section',
            text: {
              type: 'mrkdwn',
              text: messageText,
            },
          },
          {
            type: 'context',
            elements: [
              {
                type: 'mrkdwn',
                text: `*Window:* ${hourWindow} | *Time:* ${new Date().toISOString()}`,
              },
            ],
          },
        ],
      });

      logger.event('slack_notification_sent', {
        userId,
        senderEmail,
        hourWindow,
      });
    } catch (error) {
      logger.event('slack_notification_failed', {
        userId,
        senderEmail,
        error: String(error),
      });
    }
  }
}

export const slackService = new SlackService();
