import { OAuthProvider } from "@prisma/client";
import { prisma } from "./db.js";
import { decrypt } from "./auth.js";

export async function notifyRateLimit(userId: string, senderEmail: string, retryAt: Date) {
  const connection = await prisma.oAuthConnection.findUnique({ where: { userId_provider: { userId, provider: OAuthProvider.SLACK } } });
  if (!connection) return false;
  const result = await fetch("https://slack.com/api/chat.postMessage", { method: "POST", headers: { authorization: `Bearer ${decrypt(connection.accessTokenEncrypted)}`, "content-type": "application/json; charset=utf-8" }, body: JSON.stringify({ channel: "#general", text: `Email sending paused for ${senderEmail}: its hourly limit was reached. Queued mail will resume after ${retryAt.toLocaleTimeString()}.` }) });
  return result.ok;
}
