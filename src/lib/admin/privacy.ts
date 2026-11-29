/**
 * Privacy helpers for the platform admin console. The platform owner runs the service and debugs faults,
 * but must not read customers' personal data. Pure (unit-tested).
 */

/** "sona7611g@gmail.com" → "s****g@g****.com". The real length is never revealed. */
export function maskEmail(email: string | null | undefined): string {
  if (!email) return "—";
  const at = email.lastIndexOf("@");
  if (at <= 0 || at === email.length - 1) return "****";
  const local = email.slice(0, at);
  const labels = email.slice(at + 1).split(".");
  const maskedLocal = local.length <= 2 ? `${local[0]}****` : `${local[0]}****${local[local.length - 1]}`;
  const first = labels[0] ?? "";
  const maskedDomain = [`${first[0] ?? ""}****`, ...labels.slice(1)].join(".");
  return `${maskedLocal}@${maskedDomain}`;
}

/** Ranges offered on the health views. */
export const HEALTH_RANGES = { "24h": 24 * 3_600_000, "7d": 7 * 86_400_000 } as const;
export type HealthRange = keyof typeof HEALTH_RANGES;
export const healthRange = (v: string | undefined): HealthRange => (v === "24h" ? "24h" : "7d");

/** Fault areas written by logOps (src/lib/ops.ts). */
export const OPS_AREAS = ["webhook", "tool", "call", "dialer", "sync", "analysis", "automation", "wallet", "payment", "numbers", "test_call", "other"] as const;
export const opsArea = (v: string | undefined) => (OPS_AREAS as readonly string[]).includes(v ?? "") ? (v as (typeof OPS_AREAS)[number]) : null;

/** "1m 05s" for a call length; "—" when unknown. */
export const callLength = (sec: number | null | undefined) => (sec === null || sec === undefined ? "—" : `${Math.floor(sec / 60)}m ${String(sec % 60).padStart(2, "0")}s`);
