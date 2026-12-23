import crypto from "node:crypto";
import fs from "node:fs/promises";
import path from "node:path";

export const MAX_ATTACHMENT_COUNT = 10;
export const MAX_ATTACHMENT_BYTES = 10 * 1024 * 1024; // 10 MB per file
export const MAX_TOTAL_ATTACHMENT_BYTES = 15 * 1024 * 1024; // 15 MB total (safe under Gmail's 25 MB limit)

export const UPLOADS_DIR = path.resolve(process.cwd(), "uploads");

export function sanitizeFilename(raw: string) {
  const base = path.basename(raw.replace(/\\/g, "/")).replace(/[\r\n\0"]/g, "").trim();
  return base.slice(0, 180) || "attachment";
}

export function resolveAttachmentPath(storageKey: string) {
  const safeKey = path.basename(storageKey);
  const fullPath = path.resolve(UPLOADS_DIR, safeKey);
  if (!fullPath.startsWith(UPLOADS_DIR + path.sep)) {
    throw new Error("Invalid attachment storage path");
  }
  return fullPath;
}

export async function saveAttachmentBuffer(buffer: Buffer) {
  await fs.mkdir(UPLOADS_DIR, { recursive: true });
  const storageKey = `${crypto.randomUUID()}.bin`;
  const fullPath = resolveAttachmentPath(storageKey);
  await fs.writeFile(fullPath, buffer);
  return storageKey;
}

export async function removeAttachmentFiles(storageKeys: string[]) {
  await Promise.all(
    storageKeys.map(async (key) => {
      try {
        await fs.unlink(resolveAttachmentPath(key));
      } catch {
        // Ignore already-deleted files
      }
    })
  );
}
