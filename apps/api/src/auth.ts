import crypto from "node:crypto";
import type { NextFunction, Request, Response } from "express";
import { prisma } from "./db.js";
import { config } from "./config.js";

const SESSION_DAYS = 14;
const hash = (value: string) => crypto.createHash("sha256").update(value).digest("hex");
const parseCookies = (header?: string) => Object.fromEntries((header ?? "").split(";").map((part) => { const idx = part.indexOf("="); return idx === -1 ? ["", ""] : [part.slice(0, idx).trim(), part.slice(idx + 1).trim()]; }).filter(([key]) => key));

export type AuthenticatedRequest = Request & { user: { id: string; email: string; name: string; avatarUrl: string | null } };

const isProd = process.env.NODE_ENV === "production";
const sessionCookieOptions = () => ({
  httpOnly: true,
  sameSite: (isProd ? "none" : "lax") as "none" | "lax",
  secure: isProd,
  path: "/"
});

export async function createSession(userId: string, response: Response) {
  const token = crypto.randomBytes(32).toString("base64url");
  const expiresAt = new Date(Date.now() + SESSION_DAYS * 86_400_000);
  await prisma.session.create({ data: { userId, tokenHash: hash(token), expiresAt } });
  response.cookie("reachinbox_session", token, { ...sessionCookieOptions(), expires: expiresAt });
}

export async function requireUser(req: Request, res: Response, next: NextFunction) {
  const token = parseCookies(req.headers.cookie).reachinbox_session;
  if (!token) return res.status(401).json({ message: "Sign in is required" });
  const session = await prisma.session.findUnique({ where: { tokenHash: hash(token) }, include: { user: true } });
  if (!session || session.expiresAt <= new Date()) return res.status(401).json({ message: "Session expired" });
  (req as AuthenticatedRequest).user = session.user;
  next();
}

export async function destroySession(req: Request, response: Response) {
  const token = parseCookies(req.headers.cookie).reachinbox_session;
  if (token) await prisma.session.deleteMany({ where: { tokenHash: hash(token) } });
  response.clearCookie("reachinbox_session", sessionCookieOptions());
}

export function oauthState(purpose: "google" | "slack", userId?: string) {
  const payload = JSON.stringify({ purpose, userId, expires: Date.now() + 600_000, nonce: crypto.randomBytes(12).toString("hex") });
  const signature = crypto.createHmac("sha256", config.sessionSecret).update(payload).digest("base64url");
  return Buffer.from(payload).toString("base64url") + "." + signature;
}

export function verifyOauthState(value: unknown, purpose: "google" | "slack") {
  if (typeof value !== "string") return undefined;
  const [encoded, signature] = value.split(".");
  if (!encoded || !signature) return undefined;
  const payload = Buffer.from(encoded, "base64url").toString();
  const expected = crypto.createHmac("sha256", config.sessionSecret).update(payload).digest("base64url");
  const sigBuf = Buffer.from(signature);
  const expBuf = Buffer.from(expected);
  if (sigBuf.length !== expBuf.length || !crypto.timingSafeEqual(sigBuf, expBuf)) return undefined;
  try {
    const parsed = JSON.parse(payload) as { purpose: string; userId?: string; expires: number };
    return parsed.purpose === purpose && parsed.expires > Date.now() ? parsed : undefined;
  } catch {
    return undefined;
  }
}

export function encrypt(value: string) {
  const key = crypto.createHash("sha256").update(config.sessionSecret).digest(); const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv("aes-256-gcm", key, iv); const encrypted = Buffer.concat([cipher.update(value, "utf8"), cipher.final()]);
  return [iv.toString("base64url"), cipher.getAuthTag().toString("base64url"), encrypted.toString("base64url")].join(".");
}
export function decrypt(value: string) {
  const [ivText, tagText, dataText] = value.split("."); const key = crypto.createHash("sha256").update(config.sessionSecret).digest();
  const decipher = crypto.createDecipheriv("aes-256-gcm", key, Buffer.from(ivText, "base64url")); decipher.setAuthTag(Buffer.from(tagText, "base64url"));
  return Buffer.concat([decipher.update(Buffer.from(dataText, "base64url")), decipher.final()]).toString("utf8");
}
