import { z } from "zod";
import { LLM_PROVIDER_IDS, validLlmModel } from "../ai/providers";
import { VAPI_VOICES } from "../agent-config";
import { rupeesToPaise } from "../wallet-math";

/**
 * Admin console form parsing. Pure (unit-tested): every amount is typed in rupees and stored in paise.
 */

const MAX_PAISE = 10_000_000_00; // ₹1 crore: a sanity cap on a single figure

/** "1,500.50" → 150050 paise. Blank allowed only when `optional`. */
const rupees = (label: string, opts: { min?: number; optional?: boolean; allowZero?: boolean } = {}) =>
  z
    .string()
    .trim()
    .transform((v, ctx) => {
      if (v === "") {
        if (opts.optional) return null;
        ctx.addIssue({ code: "custom", message: `Enter ${label}.` });
        return z.NEVER;
      }
      const p = rupeesToPaise(v);
      if (p === null || Math.abs(p) > MAX_PAISE) {
        ctx.addIssue({ code: "custom", message: `${label} must be an amount in rupees, e.g. 500 or 6.50.` });
        return z.NEVER;
      }
      if (p < (opts.min ?? 0) || (!opts.allowZero && p === 0 && !opts.optional)) {
        ctx.addIssue({ code: "custom", message: `${label} is too small.` });
        return z.NEVER;
      }
      return p;
    });

const str = (fd: FormData, k: string) => {
  const v = fd.get(k);
  return typeof v === "string" ? v : "";
};

/** Wallet top-up / deduction by the platform owner. `direction` "add" credits, "deduct" debits. */
export const adjustmentSchema = z.object({
  direction: z.enum(["add", "deduct"]),
  kind: z.enum(["adjustment", "bonus", "refund"]),
  amountPaise: rupees("the amount", { min: 1 }),
  note: z.string().trim().min(3, "Write a short reason (it appears in the customer's history).").max(300),
});
export function parseAdjustment(fd: FormData) {
  const r = adjustmentSchema.safeParse({ direction: str(fd, "direction") || "add", kind: str(fd, "kind") || "adjustment", amountPaise: str(fd, "amount"), note: str(fd, "note") });
  if (!r.success) return r;
  // Money is only taken away as an "adjustment"; bonus and refund always add.
  if (r.data.direction === "deduct" && r.data.kind !== "adjustment") {
    return { success: false as const, error: new z.ZodError([{ code: "custom", path: ["kind"], message: "A deduction is always an adjustment." }]) };
  }
  return { success: true as const, data: { ...r.data, signedPaise: r.data.direction === "deduct" ? -r.data.amountPaise! : r.data.amountPaise! } };
}

/** Per-minute rate override (blank = platform default) and credit limit. */
export const commercialsSchema = z.object({
  ratePaise: rupees("the rate per minute", { min: 1, optional: true }),
  creditLimitPaise: rupees("the credit limit", { optional: true, allowZero: true }),
});
export function parseCommercials(fd: FormData) {
  return commercialsSchema.safeParse({ ratePaise: str(fd, "rate"), creditLimitPaise: str(fd, "creditLimit") });
}

/** The AI model (and optionally the voice) for every agent of a workspace. */
export function parseModel(fd: FormData) {
  const provider = str(fd, "llmProvider");
  const model = str(fd, "llmModel").trim();
  const voice = str(fd, "voiceId").trim();
  if (!LLM_PROVIDER_IDS.includes(provider as never)) return { success: false as const, message: "Choose an AI provider." };
  if (!validLlmModel(provider, model)) return { success: false as const, message: "Choose a model of that provider." };
  if (voice && !VAPI_VOICES.some((v) => v.id === voice)) return { success: false as const, message: "Choose a voice from the list." };
  return { success: true as const, data: { provider, model, voiceId: voice || null } };
}

/** Platform pricing (Admin → Pricing). */
export const pricingSchema = z.object({
  defaultRatePaise: rupees("the default rate per minute", { min: 1 }),
  billingStepSeconds: z.union([z.literal(60), z.literal(1)]),
  minRechargePaise: rupees("the minimum recharge", { min: 100 }),
  welcomeCreditPaise: rupees("the welcome credit", { allowZero: true }),
  lowBalancePaise: rupees("the low-balance warning", { allowZero: true }),
  billTestCalls: z.boolean(),
  gstPercent: z.number().int().min(0, "GST cannot be negative.").max(28, "GST above 28% is not valid in India."),
});
export function parsePricing(fd: FormData) {
  return pricingSchema.safeParse({
    defaultRatePaise: str(fd, "defaultRate"),
    billingStepSeconds: Number(str(fd, "billingStep")),
    minRechargePaise: str(fd, "minRecharge"),
    welcomeCreditPaise: str(fd, "welcomeCredit") || "0",
    lowBalancePaise: str(fd, "lowBalance") || "0",
    billTestCalls: fd.get("billTestCalls") === "on",
    gstPercent: Number(str(fd, "gstPercent") || "0"),
  });
}

/** Paise → the rupee figure shown back in a form field ("6.5", "500"). */
export const paiseToInput = (p: number | null | undefined) => (p === null || p === undefined ? "" : String(p / 100));
