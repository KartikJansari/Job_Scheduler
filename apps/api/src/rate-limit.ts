import { createClient } from "redis";
import { config } from "./config.js";

const redis = createClient({ url: config.redisUrl });
redis.on("error", (error) => console.error("Redis rate-limit client error", error));
let connection: Promise<unknown> | undefined;
async function ready() { connection ??= redis.connect(); await connection; }

export async function reserveHourlySlot(senderId: string, hourlyLimit: number) {
  await ready();
  const now = new Date();
  const nextHour = new Date(now);
  nextHour.setUTCMinutes(0, 0, 0);
  nextHour.setUTCHours(nextHour.getUTCHours() + 1);
  const window = `${now.getUTCFullYear()}-${now.getUTCMonth()}-${now.getUTCDate()}-${now.getUTCHours()}`;
  const key = `rate-limit:${senderId}:${window}`;
  const result = await redis.multi().incr(key).pExpireAt(key, nextHour.getTime()).exec();
  const count = Number(result?.[0] ?? 0);
  return { allowed: count <= hourlyLimit, count, retryAt: nextHour };
}

export async function claimRateLimitNotification(senderId: string) {
  await ready();
  const hourKey = new Date().toISOString().slice(0, 13);
  const key = `rate-limit-notice:${senderId}:${hourKey}`;
  return (await redis.set(key, "sent", { NX: true, EX: 3600 })) === "OK";
}

export async function storeAuthHandoff(codeHash: string, userId: string) {
  await ready();
  await redis.set(`auth-handoff:${codeHash}`, userId, { EX: 60 });
}

export async function consumeAuthHandoff(codeHash: string) {
  await ready();
  return redis.getDel(`auth-handoff:${codeHash}`);
}
