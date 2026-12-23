import crypto from "node:crypto";
import express from "express";
import cors from "cors";
import { z } from "zod";
import { DeliveryStatus, OAuthProvider, Prisma } from "@prisma/client";
import { config } from "./config.js";
import { prisma } from "./db.js";
import { enqueueDelivery, emailQueue } from "./queue.js";
import { createSession, decrypt, destroySession, encrypt, oauthState, requireUser, type AuthenticatedRequest, verifyOauthState } from "./auth.js";
import { consumeAuthHandoff, storeAuthHandoff } from "./rate-limit.js";
import {
  MAX_ATTACHMENT_BYTES,
  MAX_ATTACHMENT_COUNT,
  MAX_TOTAL_ATTACHMENT_BYTES,
  removeAttachmentFiles,
  resolveAttachmentPath,
  sanitizeFilename,
  saveAttachmentBuffer
} from "./attachments.js";
import { indexDelivery } from "./search.js";
import "./worker.js";

const app = express();
app.set("trust proxy", 1);
app.use(cors({ origin: config.webOrigin, credentials: true }));
app.use(express.json({ limit: "25mb" }));
const attachmentInput = z.object({
  filename: z.string().min(1).max(255),
  contentType: z.string().max(200).optional(),
  contentBase64: z.string().min(1)
});
const campaignInput = z.object({
  senderId: z.string(),
  subject: z.string().min(1).max(200),
  body: z.string().min(1),
  recipients: z.array(z.string().email()).min(1).max(10_000),
  startsAt: z.string().datetime(),
  delaySeconds: z.number().int().min(0).max(3600),
  hourlyLimit: z.number().int().min(1).max(10_000),
  attachments: z.array(attachmentInput).max(MAX_ATTACHMENT_COUNT).optional()
});
const senderInput = z.object({ email: z.string().email(), displayName: z.string().min(1).max(100), hourlyLimit: z.number().int().min(1).max(10_000).optional() });
app.get("/health", (_req, res) => res.json({ ok: true }));

const redirectAuthError = (res: express.Response, code: string) => res.redirect(`${config.webOrigin}/?authError=${encodeURIComponent(code)}`);
app.get("/auth/google", (req, res) => {
  if (!config.google.clientId || !config.google.clientSecret || !config.google.callbackUrl) {
    if (req.accepts("html", "json") === "json") return res.status(503).json({ message: "Google OAuth is not configured. Set GOOGLE_CLIENT_ID and GOOGLE_CLIENT_SECRET in apps/api/.env." });
    return redirectAuthError(res, "google_not_configured");
  }
  const query = new URLSearchParams({
    client_id: config.google.clientId,
    redirect_uri: config.google.callbackUrl,
    response_type: "code",
    scope: "openid email profile https://www.googleapis.com/auth/gmail.send",
    state: oauthState("google"),
    access_type: "offline",
    prompt: "consent select_account"
  });
  res.redirect(`https://accounts.google.com/o/oauth2/v2/auth?${query}`);
});
app.get("/auth/google/callback", async (req, res) => {
  try {
    if (typeof req.query.error === "string") return redirectAuthError(res, "google_denied");
    const state = verifyOauthState(req.query.state, "google");
    const code = typeof req.query.code === "string" ? req.query.code : undefined;
    if (!state || !code || !config.google.clientId || !config.google.clientSecret || !config.google.callbackUrl) return redirectAuthError(res, "google_state_invalid");
    const tokenResponse = await fetch("https://oauth2.googleapis.com/token", { method: "POST", headers: { "content-type": "application/x-www-form-urlencoded" }, body: new URLSearchParams({ code, client_id: config.google.clientId, client_secret: config.google.clientSecret, redirect_uri: config.google.callbackUrl, grant_type: "authorization_code" }) });
    const token = await tokenResponse.json() as { access_token?: string; refresh_token?: string; expires_in?: number; scope?: string };
    if (!tokenResponse.ok || !token.access_token) {
      console.error("Google token exchange failed", tokenResponse.status, token);
      return redirectAuthError(res, "google_token_failed");
    }
    const profileResponse = await fetch("https://openidconnect.googleapis.com/v1/userinfo", { headers: { authorization: `Bearer ${token.access_token}` } });
    const profile = await profileResponse.json() as { sub?: string; email?: string; name?: string; picture?: string };
    if (!profileResponse.ok || !profile.sub || !profile.email) {
      console.error("Google profile lookup failed", profileResponse.status, profile);
      return redirectAuthError(res, "google_profile_failed");
    }
    const user = await prisma.user.upsert({ where: { googleId: profile.sub }, update: { email: profile.email, name: profile.name ?? profile.email, avatarUrl: profile.picture }, create: { googleId: profile.sub, email: profile.email, name: profile.name ?? profile.email, avatarUrl: profile.picture } });
    const existingConn = await prisma.oAuthConnection.findUnique({ where: { userId_provider: { userId: user.id, provider: OAuthProvider.GOOGLE } } });
    let prevRefresh: string | undefined;
    if (existingConn) {
      try { prevRefresh = (JSON.parse(decrypt(existingConn.accessTokenEncrypted)) as { refresh_token?: string }).refresh_token; } catch { /* ignore */ }
    }
    const storedGoogleToken = encrypt(JSON.stringify({
      access_token: token.access_token,
      refresh_token: token.refresh_token ?? prevRefresh,
      expires_at: Date.now() + (token.expires_in ?? 3600) * 1000,
      scope: token.scope
    }));
    await prisma.oAuthConnection.upsert({
      where: { userId_provider: { userId: user.id, provider: OAuthProvider.GOOGLE } },
      update: { accessTokenEncrypted: storedGoogleToken },
      create: { userId: user.id, provider: OAuthProvider.GOOGLE, accessTokenEncrypted: storedGoogleToken }
    });
    if (process.env.NODE_ENV === "production") {
      const handoffCode = crypto.randomBytes(32).toString("base64url");
      const handoffHash = crypto.createHash("sha256").update(handoffCode).digest("hex");
      await storeAuthHandoff(handoffHash, user.id);
      return res.redirect(`${config.webOrigin}/auth/exchange?code=${encodeURIComponent(handoffCode)}`);
    }
    await createSession(user.id, res);
    res.redirect(config.webOrigin);
  } catch (error) {
    console.error("Google OAuth callback error", error);
    return redirectAuthError(res, "google_callback_error");
  }
});
app.get("/auth/exchange", async (req, res) => {
  try {
    const code = typeof req.query.code === "string" ? req.query.code : "";
    if (!code) return redirectAuthError(res, "google_state_invalid");
    const handoffHash = crypto.createHash("sha256").update(code).digest("hex");
    const userId = await consumeAuthHandoff(handoffHash);
    if (!userId) return redirectAuthError(res, "google_state_invalid");
    await createSession(userId, res);
    return res.redirect(config.webOrigin);
  } catch (error) {
    console.error("Auth handoff exchange error", error);
    return redirectAuthError(res, "google_callback_error");
  }
});
app.post("/auth/logout", async (req, res, next) => { try { await destroySession(req, res); res.status(204).end(); } catch (error) { next(error); } });
app.get("/auth/me", requireUser, (req, res) => res.json({ user: (req as AuthenticatedRequest).user }));

app.get("/api/senders", requireUser, async (req, res) => { const user = (req as AuthenticatedRequest).user; res.json({ senders: await prisma.senderProfile.findMany({ where: { userId: user.id }, orderBy: { email: "asc" } }) }); });
app.post("/api/senders", requireUser, async (req, res, next) => {
  try {
    const data = senderInput.parse(req.body);
    const user = (req as AuthenticatedRequest).user;
    const sender = await prisma.senderProfile.create({ data: { userId: user.id, email: data.email.toLowerCase(), displayName: data.displayName, hourlyLimit: data.hourlyLimit ?? config.defaultHourlyLimit } });
    res.status(201).json({ sender });
  } catch (error) {
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002") {
      return res.status(409).json({ message: "A sender with this email already exists." });
    }
    next(error);
  }
});
const validStatuses = new Set<string>(Object.values(DeliveryStatus));
app.get("/api/deliveries", requireUser, async (req, res) => {
  const user = (req as AuthenticatedRequest).user;
  const rawStatus = typeof req.query.status === "string" ? req.query.status : undefined;
  const statuses = rawStatus ? rawStatus.split(",").map((s) => s.trim()).filter((s) => validStatuses.has(s)) as DeliveryStatus[] : [];
  const search = typeof req.query.search === "string" ? req.query.search.trim() : undefined;
  const isHistory = statuses.length > 0 && statuses.every((s) => s === DeliveryStatus.SENT || s === DeliveryStatus.FAILED);
  const deliveries = await prisma.emailDelivery.findMany({
    where: {
      campaign: { userId: user.id },
      ...(statuses.length ? { status: { in: statuses } } : {}),
      ...(search ? { OR: [{ recipientEmail: { contains: search, mode: "insensitive" } }, { campaign: { subject: { contains: search, mode: "insensitive" } } }] } : {})
    },
    include: {
      campaign: {
        select: {
          subject: true,
          body: true,
          attachments: { select: { id: true, filename: true, contentType: true, sizeBytes: true }, orderBy: { createdAt: "asc" } }
        }
      },
      sender: { select: { email: true, displayName: true } }
    },
    orderBy: isHistory ? { updatedAt: "desc" } : { scheduledAt: "asc" },
    take: 100
  });
  res.json({ deliveries });
});
app.delete("/api/deliveries/:id", requireUser, async (req, res, next) => {
  try {
    const user = (req as AuthenticatedRequest).user;
    const id = Array.isArray(req.params.id) ? req.params.id[0] : req.params.id;
    if (!id) return res.status(400).json({ message: "Delivery ID is required." });
    const delivery = await prisma.emailDelivery.findFirst({
      where: { id, campaign: { userId: user.id } },
      select: { id: true, status: true, campaignId: true }
    });
    if (!delivery) return res.status(404).json({ message: "Scheduled email not found." });
    if (delivery.status === DeliveryStatus.SENT) {
      return res.status(409).json({ message: "This email has already been sent and cannot be deleted." });
    }
    if (delivery.status === DeliveryStatus.PROCESSING) {
      return res.status(409).json({ message: "This email is currently sending and cannot be cancelled." });
    }

    const job = await emailQueue.getJob(`delivery-${delivery.id}`);
    if (job) {
      const state = await job.getState();
      if (state === "active") {
        return res.status(409).json({ message: "This email is currently sending and cannot be cancelled." });
      }
      try {
        await job.remove();
      } catch {
        return res.status(409).json({ message: "This email is currently being processed and cannot be cancelled." });
      }
    }

    await prisma.emailDelivery.delete({ where: { id: delivery.id } });
    const remaining = await prisma.emailDelivery.count({ where: { campaignId: delivery.campaignId } });
    if (remaining === 0) {
      const files = await prisma.attachment.findMany({ where: { campaignId: delivery.campaignId }, select: { storageKey: true } });
      await prisma.campaign.deleteMany({ where: { id: delivery.campaignId, deliveries: { none: {} } } });
      if (files.length) void removeAttachmentFiles(files.map((f) => f.storageKey));
    }
    if (config.elasticsearchUrl) {
      void fetch(`${config.elasticsearchUrl}/email-deliveries/_doc/${delivery.id}`, { method: "DELETE" }).catch(() => {});
    }
    res.status(204).end();
  } catch (error) { next(error); }
});
app.get("/api/attachments/:id", requireUser, async (req, res, next) => {
  try {
    const user = (req as AuthenticatedRequest).user;
    const id = Array.isArray(req.params.id) ? req.params.id[0] : req.params.id;
    if (!id) return res.status(400).json({ message: "Attachment ID is required." });
    const attachment = await prisma.attachment.findFirst({
      where: { id, campaign: { userId: user.id } },
      select: { filename: true, contentType: true, storageKey: true }
    });
    if (!attachment) return res.status(404).json({ message: "Attachment not found." });
    const fullPath = resolveAttachmentPath(attachment.storageKey);
    res.setHeader("X-Content-Type-Options", "nosniff");
    res.setHeader("Content-Type", attachment.contentType || "application/octet-stream");
    res.setHeader("Content-Disposition", `attachment; filename="${sanitizeFilename(attachment.filename)}"`);
    res.sendFile(fullPath, (err) => {
      if (err && !res.headersSent) res.status(404).json({ message: "Attachment file is missing." });
    });
  } catch (error) { next(error); }
});
app.post("/api/campaigns", requireUser, async (req, res, next) => {
  const savedKeys: string[] = [];
  try {
    const data = campaignInput.parse(req.body); const user = (req as AuthenticatedRequest).user; const start = new Date(data.startsAt);
    const recipients = [...new Set(data.recipients.map((value) => value.toLowerCase()))];
    const sender = await prisma.senderProfile.findFirst({ where: { id: data.senderId, userId: user.id } });
    if (!sender) return res.status(403).json({ message: "Sender does not belong to this account" });

    const decodedAttachments: { filename: string; contentType: string; sizeBytes: number; buffer: Buffer }[] = [];
    let totalBytes = 0;
    for (const raw of data.attachments ?? []) {
      const cleaned = raw.contentBase64.replace(/^data:[^;]+;base64,/, "").trim();
      const buffer = Buffer.from(cleaned, "base64");
      if (!buffer.length) return res.status(400).json({ message: `Attachment "${raw.filename}" is empty.` });
      if (buffer.length > MAX_ATTACHMENT_BYTES) {
        return res.status(400).json({ message: `"${raw.filename}" exceeds the 10 MB per-file limit.` });
      }
      totalBytes += buffer.length;
      if (totalBytes > MAX_TOTAL_ATTACHMENT_BYTES) {
        return res.status(400).json({ message: "Total attachments exceed the 15 MB campaign limit." });
      }
      decodedAttachments.push({
        filename: sanitizeFilename(raw.filename),
        contentType: raw.contentType?.trim() || "application/octet-stream",
        sizeBytes: buffer.length,
        buffer
      });
    }

    const storedAttachments: { filename: string; contentType: string; sizeBytes: number; storageKey: string }[] = [];
    for (const file of decodedAttachments) {
      const storageKey = await saveAttachmentBuffer(file.buffer);
      savedKeys.push(storageKey);
      storedAttachments.push({
        filename: file.filename,
        contentType: file.contentType,
        sizeBytes: file.sizeBytes,
        storageKey
      });
    }

    const campaign = await prisma.$transaction(async (tx) => {
      const record = await tx.campaign.create({
        data: {
          userId: user.id,
          senderId: sender.id,
          subject: data.subject,
          body: data.body,
          startsAt: start,
          delaySeconds: data.delaySeconds,
          hourlyLimit: data.hourlyLimit,
          ...(storedAttachments.length ? { attachments: { createMany: { data: storedAttachments } } } : {})
        }
      });
      const deliveries = await Promise.all(recipients.map((recipientEmail, sequence) => tx.emailDelivery.create({
        data: { campaignId: record.id, senderId: sender.id, recipientEmail, sequence, scheduledAt: new Date(start.getTime() + sequence * data.delaySeconds * 1000) },
        include: { campaign: { select: { subject: true } }, sender: { select: { email: true } } }
      })));
      return { record, deliveries };
    }, { timeout: 30_000 });
    await Promise.all(campaign.deliveries.map(async (delivery) => { await enqueueDelivery(delivery.id, delivery.scheduledAt); void indexDelivery(delivery).catch((error) => console.error("Could not index scheduled delivery", error)); }));
    res.status(201).json({ campaignId: campaign.record.id, recipientCount: campaign.deliveries.length, attachmentCount: storedAttachments.length });
  } catch (error) {
    if (savedKeys.length) void removeAttachmentFiles(savedKeys);
    next(error);
  }
});

app.get("/api/integrations/slack/connect", requireUser, (req, res) => { const user = (req as AuthenticatedRequest).user; if (!config.slack.clientId || !config.slack.callbackUrl) return res.status(503).json({ message: "Slack OAuth is not configured" }); const query = new URLSearchParams({ client_id: config.slack.clientId, redirect_uri: config.slack.callbackUrl, scope: "chat:write", state: oauthState("slack", user.id) }); res.redirect(`https://slack.com/oauth/v2/authorize?${query}`); });
app.get("/api/integrations/slack/callback", async (req, res, next) => { try { const state = verifyOauthState(req.query.state, "slack"); const code = typeof req.query.code === "string" ? req.query.code : undefined; if (!state?.userId || !code || !config.slack.clientId || !config.slack.clientSecret || !config.slack.callbackUrl) return res.status(400).send("Slack connection could not be verified."); const response = await fetch("https://slack.com/api/oauth.v2.access", { method: "POST", headers: { "content-type": "application/x-www-form-urlencoded" }, body: new URLSearchParams({ code, client_id: config.slack.clientId, client_secret: config.slack.clientSecret, redirect_uri: config.slack.callbackUrl }) }); const result = await response.json() as { ok?: boolean; access_token?: string; team?: { id?: string } }; if (!response.ok || !result.ok || !result.access_token) return res.status(401).send("Slack token exchange failed."); await prisma.oAuthConnection.upsert({ where: { userId_provider: { userId: state.userId, provider: OAuthProvider.SLACK } }, update: { workspaceId: result.team?.id, accessTokenEncrypted: encrypt(result.access_token) }, create: { userId: state.userId, provider: OAuthProvider.SLACK, workspaceId: result.team?.id, accessTokenEncrypted: encrypt(result.access_token) } }); res.redirect(`${config.webOrigin}?slack=connected`); } catch (error) { next(error); } });
app.delete("/api/integrations/slack", requireUser, async (req, res, next) => { try { const user = (req as AuthenticatedRequest).user; await prisma.oAuthConnection.deleteMany({ where: { userId: user.id, provider: OAuthProvider.SLACK } }); res.status(204).end(); } catch (error) { next(error); } });
app.use((error: unknown, _req: express.Request, res: express.Response, _next: express.NextFunction) => { if (error instanceof z.ZodError) return res.status(400).json({ message: "Invalid request", issues: error.issues }); console.error(error); res.status(500).json({ message: "Unexpected server error" }); });
app.listen(config.port, () => console.log(`API listening on http://localhost:${config.port}`));
