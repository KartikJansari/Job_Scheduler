import "dotenv/config";

const required = (value: string | undefined, name: string) => {
  if (!value) throw new Error(`Missing required configuration: ${name}`);
  return value;
};

export const config = {
  port: Number(process.env.PORT ?? 4000),
  databaseUrl: required(process.env.DATABASE_URL, "DATABASE_URL"),
  redisUrl: required(process.env.REDIS_URL, "REDIS_URL"),
  webOrigin: (process.env.WEB_ORIGIN ?? "http://localhost:5173").replace(/\/+$/, ""),
  concurrency: Number(process.env.WORKER_CONCURRENCY ?? 10),
  defaultDelaySeconds: Number(process.env.DEFAULT_EMAIL_DELAY_SECONDS ?? 2),
  defaultHourlyLimit: Number(process.env.DEFAULT_MAX_EMAILS_PER_HOUR_PER_SENDER ?? 200),
  sessionSecret: required(process.env.SESSION_SECRET, "SESSION_SECRET"),
  elasticsearchUrl: process.env.ELASTICSEARCH_URL ?? "http://localhost:9200",
  google: { clientId: process.env.GOOGLE_CLIENT_ID, clientSecret: process.env.GOOGLE_CLIENT_SECRET, callbackUrl: process.env.GOOGLE_CALLBACK_URL },
  slack: { clientId: process.env.SLACK_CLIENT_ID, clientSecret: process.env.SLACK_CLIENT_SECRET, callbackUrl: process.env.SLACK_CALLBACK_URL },
  smtp: {
    host: process.env.SMTP_HOST || process.env.ETHEREAL_HOST,
    port: Number(process.env.SMTP_PORT || process.env.ETHEREAL_PORT || 587),
    user: process.env.SMTP_USER || process.env.ETHEREAL_USER,
    pass: process.env.SMTP_PASS || process.env.ETHEREAL_PASS
  }
};
