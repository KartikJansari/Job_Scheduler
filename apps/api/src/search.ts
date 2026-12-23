import type { EmailDelivery } from "@prisma/client";
import { config } from "./config.js";

export async function indexDelivery(delivery: EmailDelivery & { campaign?: { subject: string }; sender?: { email: string } }) {
  if (!config.elasticsearchUrl) return;
  const document = { id: delivery.id, recipientEmail: delivery.recipientEmail, subject: delivery.campaign?.subject, sender: delivery.sender?.email, status: delivery.status, scheduledAt: delivery.scheduledAt, sentAt: delivery.sentAt, updatedAt: delivery.updatedAt };
  const response = await fetch(`${config.elasticsearchUrl}/email-deliveries/_doc/${delivery.id}`, { method: "PUT", headers: { "content-type": "application/json" }, body: JSON.stringify(document) });
  if (!response.ok) throw new Error(`Elasticsearch indexing failed: ${response.status}`);
}
