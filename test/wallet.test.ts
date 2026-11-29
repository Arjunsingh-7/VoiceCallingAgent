import { describe, expect, it } from "vitest";
import { entitlement } from "../src/lib/billing/plans";
import { billableSeconds, chargePaise, formatPaise, maxCallSeconds, minutesLeft, rupeesToPaise, withGst } from "../src/lib/wallet-math";

describe("wallet arithmetic", () => {
  it("bills every started minute (or per second)", () => {
    expect(billableSeconds(0, 60)).toBe(0);
    expect(billableSeconds(1, 60)).toBe(60);
    expect(billableSeconds(60, 60)).toBe(60);
    expect(billableSeconds(61, 60)).toBe(120);
    expect(billableSeconds(61, 1)).toBe(61);
    expect(billableSeconds(null, 60)).toBe(0);
  });

  it("charges at the per-minute rate, rounded up to the paisa", () => {
    expect(chargePaise(120, 600)).toBe(1200); // 2 min at ₹6
    expect(chargePaise(61, 600)).toBe(610); // per-second billing
    expect(chargePaise(1, 599)).toBe(10); // 9.98 paise → 10
    expect(chargePaise(0, 600)).toBe(0);
  });

  it("caps a call at what the wallet pays for", () => {
    expect(maxCallSeconds(1800, 0, 600, 60, 900)).toBe(180); // ₹18 at ₹6/min = 3 min
    expect(maxCallSeconds(599, 0, 600, 60, 900)).toBe(0); // less than one minute: no call
    expect(maxCallSeconds(100_000, 0, 600, 60, 900)).toBe(900); // the agent's own cap
    expect(maxCallSeconds(0, 1200, 600, 60, 900)).toBe(120); // credit limit counts
    expect(minutesLeft(3000, 0, 600)).toBe(5);
  });

  it("formats and parses rupees", () => {
    expect(formatPaise(123450)).toBe("₹1,234.50");
    expect(formatPaise(50000)).toBe("₹500");
    expect(formatPaise(-250)).toBe("−₹2.50");
    expect(rupeesToPaise("1,500")).toBe(150000);
    expect(rupeesToPaise("abc")).toBeNull();
    expect(withGst(100000, 18)).toBe(118000);
  });

  it("an empty wallet keeps every feature but stops calls", () => {
    const base = { plan: "trial", subscriptionStatus: "trialing", trialEndsAt: null, currentPeriodEnd: null, lowBalancePaise: 20000, minCallPaise: 600 };
    const empty = entitlement({ ...base, walletPaise: 100, creditLimitPaise: 0 });
    expect(empty.active).toBe(true);
    expect(empty.canCall).toBe(false);
    expect(empty.message).toMatch(/Recharge/);
    const low = entitlement({ ...base, walletPaise: 10000, creditLimitPaise: 0 });
    expect(low.canCall).toBe(true);
    expect(low.message).toMatch(/Low wallet balance/);
    const ok = entitlement({ ...base, walletPaise: 500000, creditLimitPaise: 0 });
    expect(ok.canCall).toBe(true);
    expect(ok.message).toBeNull();
    expect(entitlement({ ...base, walletPaise: 0, usePlatformKeys: true }).state).toBe("complimentary");
  });
});
