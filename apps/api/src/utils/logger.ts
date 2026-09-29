import pino from 'pino';

export type LogEvent =
  | 'campaign_created'
  | 'email_queued'
  | 'email_processing'
  | 'email_sent'
  | 'email_failed'
  | 'rate_limit_reached'
  | 'email_rescheduled'
  | 'slack_notification_sent'
  | 'slack_notification_failed';

const baseLogger = pino({
  level: process.env.NODE_ENV === 'test' ? 'silent' : 'info',
  transport:
    process.env.NODE_ENV !== 'production'
      ? {
          target: 'pino-pretty',
          options: {
            colorize: true,
            translateTime: 'SYS:standard',
            ignore: 'pid,hostname',
          },
        }
      : undefined,
  redact: {
    paths: [
      'password',
      'passwordHash',
      'accessToken',
      'token',
      'authorization',
      'cookie',
      'GOOGLE_CLIENT_SECRET',
      'SLACK_CLIENT_SECRET',
      'SESSION_SECRET',
      'JWT_SECRET',
    ],
    censor: '[REDACTED]',
  },
});

export const logger = {
  info: (msg: string, obj?: Record<string, any>) => baseLogger.info(obj, msg),
  warn: (msg: string, obj?: Record<string, any>) => baseLogger.warn(obj, msg),
  error: (msg: string, obj?: Record<string, any>) => baseLogger.error(obj, msg),
  debug: (msg: string, obj?: Record<string, any>) => baseLogger.debug(obj, msg),

  event: (event: LogEvent, data: Record<string, any>) => {
    baseLogger.info({ event, ...data }, `[EVENT: ${event}]`);
  },
};
