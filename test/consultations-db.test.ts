import { afterAll, describe, expect, it } from "vitest";
import { prisma } from "../src/lib/db";
import { loadOrg } from "../src/lib/org";
import { bookConsultation } from "../src/lib/consultations";
import { forOrg } from "../src/lib/tenant";

/** Consultations on a real Postgres (only when TEST_DATABASE_URL is set). */
const run = Boolean(process.env.TEST_DATABASE_URL);

describe.skipIf(!run)("book_consultation on a real database", () => {
  const ids: number[] = [];
  afterAll(async () => {
    if (ids.length) await prisma.organization.deleteMany({ where: { id: { in: ids } } });
    await prisma.$disconnect();
  });

  it("saves an interested lead once per call and keeps it inside its workspace", async () => {
    const stamp = Date.now();
    const a = await prisma.organization.create({ data: { name: `Consult A ${stamp}`, publicKey: `ca${stamp}`.padEnd(20, "x") } });
    const b = await prisma.organization.create({ data: { name: `Consult B ${stamp}`, publicKey: `cb${stamp}`.padEnd(20, "x") } });
    ids.push(a.id, b.id);
    const org = (await loadOrg(a.id))!;
    const settings = { defaultCountry: "+91", timezone: "Asia/Kolkata" };
    const call = await prisma.call.create({ data: { organizationId: a.id, direction: "INBOUND", provider: "vapi", externalId: `cons-${stamp}`, status: "in-progress", fromNumber: "+919811122233" } });

    const first = await bookConsultation(org, call, null, { name: "Ravi Kumar", topic: "Rooftop solar" }, settings);
    expect(first.saved).toBe(true);
    expect(first.reply).toMatchObject({ saved: true, phone_ends_with: "2233" });

    // Same call again with a preferred time and another number: the same consultation is updated.
    const when = new Date(Date.now() + 3 * 86_400_000).toISOString().slice(0, 10);
    const again = await bookConsultation(org, call, null, { name: "Ravi Kumar", phone: "98765 43210", date: when, time: "11:30" }, settings);
    expect(again.scheduled).toBe(true);
    const rows = await forOrg(a.id).consultation.findMany();
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ name: "Ravi Kumar", phone: "+919876543210", status: "scheduled", callId: call.id, isTest: false });

    // The caller became an interested CRM contact, and an appointment exists for the chosen time.
    const contact = await forOrg(a.id).contact.findFirst({ where: { phone: "+919811122233" } });
    expect(contact?.status).toBe("INTERESTED");
    expect(await forOrg(a.id).appointment.count({ where: { callId: call.id } })).toBe(1);

    // A bad number asks the agent to repeat it, nothing is saved twice.
    const bad = await bookConsultation(org, call, null, { name: "Ravi", phone: "123" }, settings);
    expect(bad.saved).toBe(false);

    // Workspace B sees nothing of A.
    expect(await forOrg(b.id).consultation.count()).toBe(0);
    expect(await forOrg(b.id).consultation.findUnique({ where: { id: rows[0].id } })).toBeNull();
    const moved = await forOrg(b.id).consultation.updateMany({ where: { id: rows[0].id }, data: { status: "cancelled" } });
    expect(moved.count).toBe(0);

    // Browser test call without a number: asks for the number first, then saves as a test (no CRM contact).
    const web = await prisma.call.create({ data: { organizationId: a.id, direction: "WEB", provider: "vapi", externalId: `consw-${stamp}`, status: "in-progress", isTest: true } });
    const need = await bookConsultation(org, web, null, { name: "Tester" }, settings);
    expect(need.reply).toMatchObject({ saved: false, need_phone: true });
    const ok = await bookConsultation(org, web, null, { name: "Tester", phone: "9876500000" }, settings);
    expect(ok.saved).toBe(true);
    expect((await forOrg(a.id).consultation.findUnique({ where: { callId: web.id } }))?.isTest).toBe(true);
    expect(await forOrg(a.id).contact.count({ where: { phone: "+919876500000" } })).toBe(0);
  });
});
