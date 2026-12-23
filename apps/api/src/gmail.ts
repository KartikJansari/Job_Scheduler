import MailComposer from "nodemailer/lib/mail-composer/index.js";
import type { Attachment } from "nodemailer/lib/mailer/index.js";
import { OAuthProvider } from "@prisma/client";
import { config } from "./config.js";
import { prisma } from "./db.js";
import { decrypt, encrypt } from "./auth.js";

type StoredGoogleToken = {
  access_token?: string;
  refresh_token?: string;
  expires_at?: number;
  scope?: string;
};

function readToken(encrypted: string): StoredGoogleToken {
  try {
    return JSON.parse(decrypt(encrypted)) as StoredGoogleToken;
  } catch {
    return {};
  }
}

export async function hasGmailSendConnection(userId: string) {
  const connection = await prisma.oAuthConnection.findUnique({
    where: { userId_provider: { userId, provider: OAuthProvider.GOOGLE } },
    select: { accessTokenEncrypted: true }
  });
  if (!connection) return false;
  const token = readToken(connection.accessTokenEncrypted);
  const hasScope = (token.scope ?? "").includes("gmail.send");
  return Boolean(hasScope && (token.access_token || token.refresh_token));
}

async function getValidAccessToken(userId: string) {
  const connection = await prisma.oAuthConnection.findUnique({
    where: { userId_provider: { userId, provider: OAuthProvider.GOOGLE } }
  });
  if (!connection) {
    throw new Error("Google account not connected for sending. Please log out and sign in with Google again.");
  }
  const token = readToken(connection.accessTokenEncrypted);
  if (token.access_token && token.expires_at && token.expires_at > Date.now() + 60_000) {
    return token.access_token;
  }
  if (!token.refresh_token) {
    if (token.access_token) return token.access_token;
    throw new Error("Google refresh token missing. Please log out and sign in with Google again.");
  }
  if (!config.google.clientId || !config.google.clientSecret) {
    throw new Error("Google OAuth credentials are not configured on the server.");
  }

  const refreshRes = await fetch("https://oauth2.googleapis.com/token", {
    method: "POST",
    headers: { "content-type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      client_id: config.google.clientId,
      client_secret: config.google.clientSecret,
      refresh_token: token.refresh_token,
      grant_type: "refresh_token"
    })
  });
  const refreshed = (await refreshRes.json()) as {
    access_token?: string;
    expires_in?: number;
    scope?: string;
    error_description?: string;
    error?: string;
  };
  if (!refreshRes.ok || !refreshed.access_token) {
    throw new Error(
      `Could not refresh Google token (${refreshed.error_description ?? refreshed.error ?? refreshRes.status}). Please log out and sign in again.`
    );
  }

  const updated: StoredGoogleToken = {
    access_token: refreshed.access_token,
    refresh_token: token.refresh_token,
    expires_at: Date.now() + (refreshed.expires_in ?? 3600) * 1000,
    scope: refreshed.scope ?? token.scope
  };
  await prisma.oAuthConnection.update({
    where: { userId_provider: { userId, provider: OAuthProvider.GOOGLE } },
    data: { accessTokenEncrypted: encrypt(JSON.stringify(updated)) }
  });
  return updated.access_token!;
}

function buildMimeMessage(message: {
  from: string;
  to: string;
  subject: string;
  html: string;
  text: string;
  attachments?: Attachment[];
}): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    const mail = new MailComposer(message);
    mail.compile().build((error, raw) => {
      if (error) return reject(error);
      resolve(raw);
    });
  });
}

export async function sendViaGmailApi(
  userId: string,
  message: {
    from: string;
    to: string;
    subject: string;
    html: string;
    text: string;
    attachments?: Attachment[];
  }
) {
  const accessToken = await getValidAccessToken(userId);
  const rawBuffer = await buildMimeMessage(message);
  const raw = rawBuffer.toString("base64url");

  const response = await fetch("https://gmail.googleapis.com/gmail/v1/users/me/messages/send", {
    method: "POST",
    headers: {
      authorization: `Bearer ${accessToken}`,
      "content-type": "application/json"
    },
    body: JSON.stringify({ raw })
  });

  const data = (await response.json()) as { id?: string; error?: { message?: string; status?: string } };
  if (!response.ok) {
    const detail = data.error?.message ?? `HTTP ${response.status}`;
    if (detail.toLowerCase().includes("has not been used in project") || detail.toLowerCase().includes("disabled")) {
      throw new Error("Gmail API is not enabled in your Google Cloud project yet. Enable Gmail API in Google Cloud Console and retry.");
    }
    throw new Error(`Gmail API send failed: ${detail}`);
  }
  return { messageId: data.id ?? "gmail-sent" };
}
