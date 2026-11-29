import "server-only";
import { createCipheriv, createDecipheriv, createHash, randomBytes } from "node:crypto";

/**
 * Secrets at rest (provider API keys, Twilio auth token, webhook secrets): AES-256-GCM with a key derived
 * from ENCRYPTION_KEY (or AUTH_SECRET if no separate key is set). Format: v1.<iv>.<tag>.<ciphertext> (base64url).
 */
function key() {
  const k = process.env.ENCRYPTION_KEY?.trim() || process.env.AUTH_SECRET?.trim();
  if (!k || k.length < 32) throw new Error("ENCRYPTION_KEY (or AUTH_SECRET) must be set, 32+ characters");
  return createHash("sha256").update(`mv-secrets:${k}`).digest();
}

export function encrypt(plain: string): string {
  const iv = randomBytes(12);
  const c = createCipheriv("aes-256-gcm", key(), iv);
  const body = Buffer.concat([c.update(plain, "utf8"), c.final()]);
  return ["v1", iv.toString("base64url"), c.getAuthTag().toString("base64url"), body.toString("base64url")].join(".");
}

export function decrypt(blob: string | null | undefined): string | null {
  if (!blob) return null;
  const [v, iv, tag, body] = blob.split(".");
  if (v !== "v1" || !iv || !tag || !body) return null;
  try {
    const d = createDecipheriv("aes-256-gcm", key(), Buffer.from(iv, "base64url"));
    d.setAuthTag(Buffer.from(tag, "base64url"));
    return Buffer.concat([d.update(Buffer.from(body, "base64url")), d.final()]).toString("utf8");
  } catch {
    return null;
  }
}

/** Random URL-safe token (webhook secrets, public ids, reset tokens). */
export const randomToken = (bytes = 32) => randomBytes(bytes).toString("base64url");
export const sha256 = (s: string) => createHash("sha256").update(s).digest("hex");

/** "••••1a2b" for showing that a key is saved without revealing it. */
export const masked = (plain: string | null) => (plain ? `••••${plain.slice(-4)}` : null);
