import { Queue } from "bullmq";
import { config } from "./config.js";

export const EMAIL_QUEUE = "email-deliveries";
export type DeliveryJob = { deliveryId: string };
export const emailQueue = new Queue<DeliveryJob>(EMAIL_QUEUE, { connection: { url: config.redisUrl } });

export async function enqueueDelivery(deliveryId: string, scheduledAt: Date) {
  const delay = Math.max(0, scheduledAt.getTime() - Date.now());
  return emailQueue.add("send-delivery", { deliveryId }, {
    jobId: `delivery-${deliveryId}`,
    delay,
    removeOnComplete: { age: 60 * 60 * 24 * 7 },
    removeOnFail: { age: 60 * 60 * 24 * 14 }
  });
}
