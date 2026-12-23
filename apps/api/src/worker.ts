import { DelayedError, Worker } from "bullmq";
import nodemailer from "nodemailer";
import { DeliveryStatus } from "@prisma/client";
import { config } from "./config.js";
import { prisma } from "./db.js";
import { EMAIL_QUEUE, type DeliveryJob } from "./queue.js";
import { resolveAttachmentPath } from "./attachments.js";
import { hasGmailSendConnection, sendViaGmailApi } from "./gmail.js";
import { claimRateLimitNotification, reserveHourlySlot } from "./rate-limit.js";
import { indexDelivery } from "./search.js";
import { notifyRateLimit } from "./slack.js";

let transportPromise: Promise<nodemailer.Transporter> | undefined;
async function getTransport() {
  if (!transportPromise) {
    transportPromise = (async () => {
      if (config.smtp.user && config.smtp.pass) {
        return nodemailer.createTransport({
          host: config.smtp.host,
          port: config.smtp.port,
          secure: config.smtp.port === 465,
          connectionTimeout: 15_000,
          greetingTimeout: 15_000,
          socketTimeout: 20_000,
          auth: { user: config.smtp.user, pass: config.smtp.pass }
        });
      }
      const account = await nodemailer.createTestAccount();
      console.log(`Created ephemeral Ethereal inbox: ${account.user}`);
      return nodemailer.createTransport({
        host: account.smtp.host,
        port: account.smtp.port,
        secure: account.smtp.secure,
        auth: { user: account.user, pass: account.pass }
      });
    })().catch((error) => {
      transportPromise = undefined;
      throw error;
    });
  }
  return transportPromise;
}

function toHtmlBody(raw: string) {
  if (/<[a-z][\s\S]*>/i.test(raw)) return raw;
  const escaped = raw.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
  return escaped.replace(/\r?\n/g, "<br/>");
}

export const emailWorker = new Worker<DeliveryJob>(EMAIL_QUEUE, async (job, token) => {
  const delivery = await prisma.emailDelivery.findUnique({
    where: { id: job.data.deliveryId },
    include: { campaign: { include: { attachments: true } }, sender: true }
  });
  if (!delivery || delivery.status === DeliveryStatus.SENT) return;

  const slot = await reserveHourlySlot(delivery.senderId, delivery.campaign.hourlyLimit);
  if (!slot.allowed) {
    const offsetMs = delivery.sequence * 1000;
    const scheduledAt = new Date(slot.retryAt.getTime() + offsetMs);
    const deferred = await prisma.emailDelivery.update({ where: { id: delivery.id }, data: { status: DeliveryStatus.DEFERRED_BY_RATE_LIMIT, scheduledAt }, include: { campaign: { select: { subject: true } }, sender: { select: { email: true } } } });
    await prisma.deliveryEvent.create({ data: { deliveryId: delivery.id, type: "rate_limited", message: `Deferred until ${scheduledAt.toISOString()}` } });
    void indexDelivery(deferred).catch((error) => console.error("Could not index deferred delivery", error));
    if (await claimRateLimitNotification(delivery.senderId)) void notifyRateLimit(delivery.campaign.userId, delivery.sender.email, slot.retryAt).catch((error) => console.error("Slack rate-limit notice failed", error));
    await job.moveToDelayed(scheduledAt.getTime(), token);
    throw new DelayedError();
  }

  await prisma.emailDelivery.update({ where: { id: delivery.id }, data: { status: DeliveryStatus.PROCESSING } });
  try {
    const mailAttachments = delivery.campaign.attachments.map((file) => ({
      filename: file.filename,
      path: resolveAttachmentPath(file.storageKey),
      contentType: file.contentType || "application/octet-stream"
    }));
    const payload = {
      from: `${delivery.sender.displayName} <${delivery.sender.email}>`,
      to: delivery.recipientEmail,
      subject: delivery.campaign.subject,
      html: toHtmlBody(delivery.campaign.body),
      text: delivery.campaign.body.replace(/<[^>]*>/g, ""),
      ...(mailAttachments.length ? { attachments: mailAttachments } : {})
    };
    let messageId = "";
    let preview: string | undefined;
    if (await hasGmailSendConnection(delivery.campaign.userId)) {
      const gmailResult = await sendViaGmailApi(delivery.campaign.userId, payload);
      messageId = gmailResult.messageId;
    } else {
      const info = await (await getTransport()).sendMail(payload);
      messageId = info.messageId;
      preview = nodemailer.getTestMessageUrl(info) || undefined;
    }
    const sent = await prisma.emailDelivery.update({ where: { id: delivery.id }, data: { status: DeliveryStatus.SENT, sentAt: new Date(), etherealPreviewUrl: preview, errorMessage: null }, include: { campaign: { select: { subject: true } }, sender: { select: { email: true } } } });
    await prisma.deliveryEvent.create({ data: { deliveryId: delivery.id, type: "sent", message: messageId } });
    void indexDelivery(sent).catch((error) => console.error("Could not index sent delivery", error));
  } catch (error) {
    const message = error instanceof Error ? error.message : "Unknown mail failure";
    const failed = await prisma.emailDelivery.update({ where: { id: delivery.id }, data: { status: DeliveryStatus.FAILED, failedAt: new Date(), errorMessage: message }, include: { campaign: { select: { subject: true } }, sender: { select: { email: true } } } });
    await prisma.deliveryEvent.create({ data: { deliveryId: delivery.id, type: "failed", message } });
    void indexDelivery(failed).catch((indexError) => console.error("Could not index failed delivery", indexError));
    throw error;
  }
}, { connection: { url: config.redisUrl }, concurrency: config.concurrency });

emailWorker.on("failed", (job, err) => {
  console.error(`Delivery job ${job?.id ?? "unknown"} failed:`, err.message);
});
emailWorker.on("error", (err) => {
  console.error("Email worker error:", err);
});
