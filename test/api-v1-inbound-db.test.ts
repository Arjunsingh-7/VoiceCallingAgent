import { afterAll, describe, expect, it } from "vitest";
import { prisma } from "../src/lib/db";
import { forOrg } from "../src/lib/tenant";
import type { ApiContext } from "../src/lib/api/auth";
import { ApiError } from "../src/lib/api/errors";
import { requestCall, scheduleCallback, upsertContact } from "../src/lib/api/inbound";
import { activeNumberIds, listPhoneNumbers, removePhoneNumber } from "../src/lib/telephony/vapi-numbers";

/**
 * Real-database test (TEST_DATABASE_URL only — never production): the incoming API never calls without
 * consent, refuses Do-Not-Call, queues inside the rules, and phone numbers stay inside their workspace.
 */
const run = Boolean(process.env.TEST_DATABASE_URL);

describe.skipIf(!run)("incoming automation API and phone numbers on a real database", () => {
  const ids: number[] = [];
  afterAll(async () => {
    if (ids.length) await prisma.organization.deleteMany({ where: { id: { in: ids } } });
    await prisma.$disconnect();
  });

  async function ctx(name: string): Promise<ApiContext & { publicKey: string }> {
    const stamp = `${Date.now()}${Math.random().toString(36).slice(2, 6)}`;
    const o = await prisma.organization.create({ data: { name, publicKey: `in${name}${stamp}`.padEnd(20, "x").slice(0, 40), plan: "trial", subscriptionStatus: "trialing", trialEndsAt: new Date(Date.now() + 7 * 86_400_000) } });
    ids.push(o.id);
    await prisma.settings.upsert({ where: { organizationId: o.id }, update: {}, create: { organizationId: o.id } });
    return { orgId: o.id, db: forOrg(o.id), userId: null, role: "MANAGER", via: "token", publicKey: o.publicKey };
  }
  const reason = async (p: Promise<unknown>) => {
    try {
      await p;
      return "ok";
    } catch (e) {
      return e instanceof ApiError ? ((e.details as { reason?: string })?.reason ?? e.code) : String(e);
    }
  };

  it("upserts contacts by phone and records / withdraws consent", async () => {
    const A = await ctx("A");
    const r1 = await upsertContact(A, { phone: "+91 98765 43210", name: "Asha", fields: { budget: "80 lakh" }, tags: ["n8n"] });
    expect(r1.created).toBe(true);
    expect(r1.contact).toMatchObject({ phone: "+919876543210", consent: false, source: "api" });
    const r2 = await upsertContact(A, { phone: "+919876543210", consent: true, fields: { city: "Pune" } });
    expect(r2.created).toBe(false);
    expect(r2.contact.consent).toBe(true);
    const row = await A.db.contact.findUnique({ where: { id: r1.contact.id } });
    expect(row?.fields).toEqual({ budget: "80 lakh", city: "Pune" });
    expect(row?.name).toBe("Asha");
    const r3 = await upsertContact(A, { phone: "+919876543210", consent: false });
    expect(r3.contact.consent).toBe(false);
    // Another workspace with the same phone gets its own, separate contact.
    const B = await ctx("B");
    const b = await upsertContact(B, { phone: "+919876543210" });
    expect(b.created).toBe(true);
    expect(b.contact.id).not.toBe(r1.contact.id);
    await expect(upsertContact(B, { phone: "+919876543210", agentId: 999999 })).rejects.toThrow(/agentId/);
  });

  it("refuses calls without consent, on Do-Not-Call, and when no provider is ready", async () => {
    const A = await ctx("C");
    const { contact } = await upsertContact(A, { phone: "+14155550123" });
    expect(await reason(requestCall(A, { contactId: contact.id }))).toBe("no_consent");
    expect(await reason(scheduleCallback(A, contact.id, { at: new Date(Date.now() + 3_600_000).toISOString() }))).toBe("no_consent");
    await upsertContact(A, { phone: "+14155550123", consent: true });
    // No Vapi / Dograh keys in this workspace: nothing can call.
    expect(await reason(requestCall(A, { phone: "+14155550123", mode: "now" }))).toBe("no_provider");
    await A.db.doNotCall.create({ data: { phone: "+14155550123", reason: "test" } as never });
    expect(await reason(requestCall(A, { contactId: contact.id }))).toBe("do_not_call");
    // Unknown contact / other workspace's contact → 404.
    const B = await ctx("D");
    expect(await reason(requestCall(B, { contactId: contact.id }))).toBe("not_found");
  });

  it("schedules a callback for a consenting contact", async () => {
    const A = await ctx("E");
    const { contact } = await upsertContact(A, { phone: "+14155550199", consent: true });
    const at = new Date(Date.now() + 2 * 3_600_000);
    const r = await scheduleCallback(A, contact.id, { at: at.toISOString(), note: "From the website form" });
    expect(r.status).toBe("scheduled");
    const row = await A.db.contact.findUnique({ where: { id: contact.id } });
    expect(row?.nextCallAt?.getTime()).toBe(at.getTime());
    expect(await A.db.task.count({ where: { contactId: contact.id, type: "CALLBACK" } })).toBe(1);
    expect(await reason(scheduleCallback(A, contact.id, { at: new Date(Date.now() - 3_600_000).toISOString() }))).toBe("bad_request");
  });

  it("keeps phone numbers inside their workspace", async () => {
    const A = await ctx("F");
    const B = await ctx("G");
    const agent = await A.db.agent.create({ data: { name: "Desk", industry: "general", agentName: "Ava", isDefault: true, vapiPhoneNumbers: "pn-1" } as never });
    const row = await A.db.phoneNumber.create({ data: { provider: "twilio", number: "+14155550100", agentId: agent.id, status: "active", vapiPhoneNumberId: "pn-1" } as never });
    await A.db.phoneNumber.create({ data: { provider: "vapi", number: "+14155550101", agentId: agent.id, status: "active", vapiPhoneNumberId: "pn-free" } as never });
    expect(await activeNumberIds(A, agent.id)).toEqual(["pn-1"]); // free Vapi numbers never dial out
    expect((await listPhoneNumbers(B)).length).toBe(0);
    expect(await B.db.phoneNumber.findUnique({ where: { id: row.id } })).toBeNull();
    // B cannot remove A's number (not found in B's scope), A's row is untouched.
    const orgB = { id: B.orgId, db: B.db, industry: "general", usePlatformKeys: false, publicKey: B.publicKey, name: "G" };
    await removePhoneNumber(orgB, row.id);
    expect(await A.db.phoneNumber.findUnique({ where: { id: row.id } })).not.toBeNull();
  });
});
