import { afterAll, describe, expect, it } from "vitest";
import { prisma } from "../src/lib/db";
import { loadOrg } from "../src/lib/org";
import { callAllowance, chargeCall, creditWallet } from "../src/lib/wallet";

/** Wallet money paths on a real Postgres (only when TEST_DATABASE_URL is set). */
const run = Boolean(process.env.TEST_DATABASE_URL);

describe.skipIf(!run)("prepaid wallet on a real database", () => {
  const ids: number[] = [];
  afterAll(async () => {
    if (ids.length) await prisma.organization.deleteMany({ where: { id: { in: ids } } });
    await prisma.$disconnect();
  });

  it("credits a payment once, charges a call once, and stops calls when empty", async () => {
    await prisma.platformConfig.upsert({ where: { id: 1 }, update: {}, create: { id: 1 } });
    const cfg = await prisma.platformConfig.findUniqueOrThrow({ where: { id: 1 } });
    const o = await prisma.organization.create({ data: { name: "Wallet test", publicKey: `wallet${Date.now()}`.padEnd(20, "x"), ratePaisePerMin: 600 } });
    ids.push(o.id);
    const org = (await loadOrg(o.id))!;

    // Empty wallet: no call may start.
    expect((await callAllowance(o.id, 900)).ok).toBe(false);

    // A payment reported twice (browser + webhook) is credited once.
    const first = await creditWallet(o.id, { kind: "recharge", amountPaise: 50_000, reference: `razorpay:pay_test_${o.id}` });
    const again = await creditWallet(o.id, { kind: "recharge", amountPaise: 50_000, reference: `razorpay:pay_test_${o.id}` });
    expect(first).toEqual({ balancePaise: 50_000, duplicate: false });
    expect(again.duplicate).toBe(true);
    expect((await prisma.organization.findUniqueOrThrow({ where: { id: o.id } })).walletPaise).toBe(50_000);

    // ₹500 at ₹6/min pays for 83 whole minutes → capped by the agent's 15-minute limit.
    const allow = await callAllowance(o.id, 900);
    expect(allow).toEqual({ ok: true, maxSeconds: 900 });

    // A 61-second call (no provider record to read) is charged once at the configured step.
    const call = await prisma.call.create({ data: { organizationId: o.id, direction: "OUTBOUND", provider: "dograh", status: "ended", durationSec: 61, endedAt: new Date() } });
    const expected = cfg.billingStepSeconds === 1 ? Math.ceil((61 * 600) / 60) : 1200;
    expect(await chargeCall(org, call.id)).toBe(expected);
    expect(await chargeCall(org, call.id)).toBeNull();
    const after = await prisma.organization.findUniqueOrThrow({ where: { id: o.id } });
    expect(after.walletPaise).toBe(50_000 - expected);
    const tx = await prisma.walletTransaction.findMany({ where: { organizationId: o.id }, orderBy: { createdAt: "asc" } });
    expect(tx.map((t) => [t.kind, t.amountPaise])).toEqual([["recharge", 50_000], ["call", -expected]]);
    expect(tx[1].balanceAfterPaise).toBe(after.walletPaise);
    expect((await prisma.call.findUniqueOrThrow({ where: { id: call.id } })).billedPaise).toBe(expected);

    // A still-running call is never charged.
    const live = await prisma.call.create({ data: { organizationId: o.id, direction: "INBOUND", provider: "dograh", status: "in-progress", durationSec: null } });
    expect(await chargeCall(org, live.id)).toBeNull();

    // Admin adjustment can remove money; the ledger keeps the running balance.
    const adj = await creditWallet(o.id, { kind: "adjustment", amountPaise: -after.walletPaise, note: "test" });
    expect(adj.balancePaise).toBe(0);
    expect((await callAllowance(o.id, 900)).ok).toBe(false);
    await expect(creditWallet(o.id, { kind: "recharge", amountPaise: -5 })).rejects.toThrow();
  });
});
