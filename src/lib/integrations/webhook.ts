import { createHmac, timingSafeEqual } from "node:crypto";

/**
 * Outgoing webhook format (n8n / any HTTPS endpoint). Pure helpers, unit-tested.
 *
 * Headers on every delivery:
 *   X-MultiVoice-Event       event name, e.g. call.completed
 *   X-MultiVoice-Delivery    idempotency key (the same event is never delivered under two keys)
 *   X-MultiVoice-Timestamp   unix seconds
 *   X-MultiVoice-Signature   sha256=<hex HMAC-SHA256(secret, `${timestamp}.${body}`)>
 */

export function signBody(secret: string, timestamp: number | string, body: string) {
  return `sha256=${createHmac("sha256", secret).update(`${timestamp}.${body}`).digest("hex")}`;
}

/** What a receiver does (documented for n8n): recompute and compare in constant time, reject old timestamps. */
export function verifySignature(secret: string, timestamp: string, body: string, signature: string, now = Date.now(), toleranceSec = 300) {
  const ts = Number(timestamp);
  if (!Number.isFinite(ts) || Math.abs(now / 1000 - ts) > toleranceSec) return false;
  const want = Buffer.from(signBody(secret, timestamp, body));
  const got = Buffer.from(signature);
  return want.length === got.length && timingSafeEqual(want, got);
}

/** Read a dotted path ("data.lead.score", "data.answers.0.value") from an object. */
export function getPath(obj: unknown, path: string): unknown {
  let cur: unknown = obj;
  for (const part of path.split(".").filter(Boolean)) {
    if (cur === null || cur === undefined) return undefined;
    if (Array.isArray(cur) && /^\d+$/.test(part)) cur = cur[Number(part)];
    else if (typeof cur === "object") cur = (cur as Record<string, unknown>)[part];
    else return undefined;
  }
  return cur;
}

/**
 * Payload mapping: { outputKey: "path.in.body" }. Empty mapping = the full body. The event name and the
 * delivery id are always included so a mapped payload can still be de-duplicated by the receiver.
 */
export function mapPayload(body: Record<string, unknown>, mapping: Record<string, string> | null | undefined): Record<string, unknown> {
  const entries = Object.entries(mapping ?? {}).filter(([k, v]) => k.trim() && typeof v === "string" && v.trim());
  if (!entries.length) return body;
  const out: Record<string, unknown> = { event: body.event, id: body.id };
  for (const [k, path] of entries) out[k.trim()] = getPath(body, path.trim()) ?? null;
  return out;
}

/** Retry back-off after a failed attempt (attempt = number of attempts made so far). null = give up. */
export const RETRY_DELAYS_MIN = [1, 5, 30, 120, 360] as const;
export const MAX_ATTEMPTS = RETRY_DELAYS_MIN.length + 1; // 6

export function nextRetryDelayMs(attempts: number): number | null {
  if (attempts >= MAX_ATTEMPTS) return null;
  const min = RETRY_DELAYS_MIN[attempts - 1];
  return min === undefined ? null : min * 60_000;
}

/** Status codes worth retrying (network errors are retried too). 4xx other than 408/425/429 are permanent. */
export const retryableStatus = (status: number) => status >= 500 || status === 408 || status === 425 || status === 429;
