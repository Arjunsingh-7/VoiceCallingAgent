import "server-only";
import { platformConfig } from "./wallet";

/**
 * What the public website shows about prices: the per-minute rate, the smallest recharge and the welcome
 * credit, all from Admin → Pricing (PlatformConfig). Falls back to the defaults when the database cannot be
 * read (for example while a page is built), so the site always renders.
 */
export type PublicPricing = {
  ratePaise: number;
  billingStepSeconds: number;
  minRechargePaise: number;
  welcomeCreditPaise: number;
  gstPercent: number;
  /** Suggested recharge amounts (paise), each at least the minimum. */
  presetsPaise: number[];
};

const DEFAULTS = { defaultRatePaise: 600, billingStepSeconds: 60, minRechargePaise: 50_000, welcomeCreditPaise: 5_000, gstPercent: 0 };

export async function publicPricing(): Promise<PublicPricing> {
  let cfg: typeof DEFAULTS = DEFAULTS;
  try {
    cfg = await platformConfig();
  } catch {
    /* keep the defaults */
  }
  const presets = [50_000, 100_000, 250_000, 500_000, 1_000_000].map((p) => Math.max(p, cfg.minRechargePaise));
  return {
    ratePaise: cfg.defaultRatePaise,
    billingStepSeconds: cfg.billingStepSeconds,
    minRechargePaise: cfg.minRechargePaise,
    welcomeCreditPaise: cfg.welcomeCreditPaise,
    gstPercent: cfg.gstPercent,
    presetsPaise: [...new Set(presets)].slice(0, 4),
  };
}

/** "every started minute" / "per second" — how calls are rounded. */
export const billingStepText = (step: number) => (step <= 1 ? "billed per second" : step === 60 ? "billed per started minute" : `billed in ${step}-second steps`);
