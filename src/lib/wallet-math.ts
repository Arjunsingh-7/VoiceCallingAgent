/**
 * Wallet arithmetic. Pure functions (unit-tested). All money is in paise (integers) so nothing is lost to
 * floating point; ₹1 = 100 paise.
 */

/** Seconds that are billed for a call: rounded up to the billing step (60 = every started minute). */
export function billableSeconds(durationSec: number | null | undefined, stepSeconds: number): number {
  const d = Math.max(0, Math.ceil(Number(durationSec) || 0));
  if (d === 0) return 0;
  const step = Math.max(1, Math.floor(stepSeconds) || 60);
  return Math.ceil(d / step) * step;
}

/** Charge for billed seconds at a per-minute rate, rounded up to the next paisa. */
export function chargePaise(billedSec: number, ratePaisePerMin: number): number {
  if (billedSec <= 0 || ratePaisePerMin <= 0) return 0;
  return Math.ceil((billedSec * ratePaisePerMin) / 60);
}

/** Money that can still be spent before calls stop. */
export const spendablePaise = (walletPaise: number, creditLimitPaise: number) => walletPaise + Math.max(0, creditLimitPaise);

/**
 * Longest call the wallet pays for (seconds), capped at `capSec`. 0 means no call may start.
 * A call needs at least one full billing step of money.
 */
export function maxCallSeconds(walletPaise: number, creditLimitPaise: number, ratePaisePerMin: number, stepSeconds: number, capSec: number): number {
  if (ratePaisePerMin <= 0) return capSec;
  const money = spendablePaise(walletPaise, creditLimitPaise);
  const step = Math.max(1, Math.floor(stepSeconds) || 60);
  const steps = Math.floor((money * 60) / (ratePaisePerMin * step));
  if (steps < 1) return 0;
  return Math.min(capSec, steps * step);
}

/** Minutes the balance still buys (for display). */
export const minutesLeft = (walletPaise: number, creditLimitPaise: number, ratePaisePerMin: number) =>
  ratePaisePerMin > 0 ? Math.max(0, Math.floor(spendablePaise(walletPaise, creditLimitPaise) / ratePaisePerMin)) : null;

/** ₹1,234.50 (negative balances keep their sign). */
export function formatPaise(paise: number, opts: { decimals?: boolean } = {}): string {
  const neg = paise < 0;
  const rupees = Math.abs(paise) / 100;
  const decimals = opts.decimals ?? !Number.isInteger(rupees);
  const s = rupees.toLocaleString("en-IN", { minimumFractionDigits: decimals ? 2 : 0, maximumFractionDigits: 2 });
  return `${neg ? "−" : ""}₹${s}`;
}

/** Parse a rupee amount typed by a person ("1,500", "99.50") into paise; null when invalid. */
export function rupeesToPaise(input: string | number): number | null {
  const n = typeof input === "number" ? input : Number(String(input).replace(/[,₹\s]/g, ""));
  if (!Number.isFinite(n)) return null;
  return Math.round(n * 100);
}

/** GST on top of a recharge: what the customer pays for `creditPaise` of wallet credit. */
export const withGst = (creditPaise: number, gstPercent: number) => creditPaise + Math.round((creditPaise * Math.max(0, gstPercent)) / 100);
