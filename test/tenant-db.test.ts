import { afterAll, describe, expect, it } from "vitest";
import { prisma } from "../src/lib/db";
import { forOrg } from "../src/lib/tenant";
import { defaultAgent, resolveAgent } from "../src/lib/agents";
import { ingestText, searchKnowledge } from "../src/lib/knowledge/search";

/**
 * Integration test against a real Postgres (runs only when TEST_DATABASE_URL is set — never against
 * production). Two organizations; each must see only its own contacts, calls and settings.
 */
const run = Boolean(process.env.TEST_DATABASE_URL);

describe.skipIf(!run)("tenant isolation on a real database", () => {
  const ids: number[] = [];
  afterAll(async () => {
    if (ids.length) await prisma.organization.deleteMany({ where: { id: { in: ids } } });
    await prisma.$disconnect();
  });

  it("keeps two organizations' data apart", async () => {
    const stamp = Date.now();
    const a = await prisma.organization.create({ data: { name: "Org A", publicKey: `testA${stamp}`.padEnd(20, "x") } });
    const b = await prisma.organization.create({ data: { name: "Org B", publicKey: `testB${stamp}`.padEnd(20, "x") } });
    ids.push(a.id, b.id);
    const A = forOrg(a.id);
    const B = forOrg(b.id);

    // The same phone number can exist in both workspaces.
    const ca = await A.contact.create({ data: { phone: "+919800000001", name: "Asha (A)" } as never });
    const cb = await B.contact.create({ data: { phone: "+919800000001", name: "Bilal (B)" } as never });
    await A.call.create({ data: { direction: "INBOUND", contactId: ca.id, recordingUrl: "https://example.com/a.wav", status: "ended" } as never });

    expect((await A.contact.findMany()).map((c) => c.name)).toEqual(["Asha (A)"]);
    expect((await B.contact.findMany()).map((c) => c.name)).toEqual(["Bilal (B)"]);
    expect(await B.call.count()).toBe(0);
    // B cannot read, change or delete A's contact even with its exact id.
    expect(await B.contact.findUnique({ where: { id: ca.id } })).toBeNull();
    await expect(B.contact.update({ where: { id: ca.id }, data: { name: "hacked" } })).rejects.toThrow();
    expect((await B.contact.deleteMany({ where: { id: ca.id } })).count).toBe(0);
    expect((await A.contact.findUnique({ where: { id: ca.id } }))?.name).toBe("Asha (A)");
    // Settings are per organization.
    await A.settings.upsert({ where: { organizationId: a.id }, update: {}, create: { businessName: "A Ltd" } as never });
    expect(await B.settings.findFirst()).toBeNull();
    expect(cb.organizationId).toBe(b.id);
  });

  it("keeps agents per organization and routes calls and knowledge to the right agent", async () => {
    const stamp = Date.now();
    const a = await prisma.organization.create({ data: { name: "Agents A", industry: "real_estate", publicKey: `agA${stamp}`.padEnd(20, "x") } });
    const b = await prisma.organization.create({ data: { name: "Agents B", publicKey: `agB${stamp}`.padEnd(20, "x") } });
    ids.push(a.id, b.id);
    const A = { id: a.id, db: forOrg(a.id), industry: a.industry };
    const B = { id: b.id, db: forOrg(b.id), industry: b.industry };

    // A default agent is created from the organization's industry when none exists.
    const main = await defaultAgent(A);
    expect(main).toMatchObject({ industry: "real_estate", agentName: "Riya", isDefault: true });
    const travel = await A.db.agent.create({ data: { name: "Travel desk", industry: "travel", agentName: "Aarav", vapiAssistantId: `asst-${stamp}`, twilioPhoneNumbers: "+14155550100" } as never });

    // B can never see or change A's agents.
    expect(await B.db.agent.findUnique({ where: { id: travel.id } })).toBeNull();
    await expect(B.db.agent.update({ where: { id: travel.id }, data: { name: "x" } })).rejects.toThrow();
    expect((await defaultAgent(B)).organizationId).toBe(b.id);

    // Calls are routed by assistant, then by the number called, then to the default agent.
    expect((await resolveAgent(A, { assistantId: `asst-${stamp}` })).id).toBe(travel.id);
    expect((await resolveAgent(A, { businessNumber: "+14155550100" })).id).toBe(travel.id);
    expect((await resolveAgent(A, { assistantId: "unknown" })).id).toBe(main.id);
    // A's assistant id means nothing in B.
    expect((await resolveAgent(B, { assistantId: `asst-${stamp}` })).organizationId).toBe(b.id);

    // Knowledge: shared documents for everyone, an agent's own documents only for that agent.
    await ingestText(A, { title: "Shared", category: "faq", kind: "md", text: "## What are your office hours?\nWe are open 9 am to 7 pm every day." });
    await ingestText(A, { title: "Travel only", category: "faq", kind: "md", agentId: travel.id, text: "## Do you arrange a Bali honeymoon package?\nYes, Bali honeymoon packages start at 62,000 rupees per person." });
    const asTravel = await searchKnowledge(A, "Bali honeymoon package", 3, travel.id);
    const asMain = await searchKnowledge(A, "Bali honeymoon package", 3, main.id);
    expect(asTravel[0]?.title).toBe("Travel only");
    expect(asMain.some((h) => h.title === "Travel only")).toBe(false);
    expect((await searchKnowledge(A, "office hours", 3, travel.id))[0]?.title).toBe("Shared");
    expect(await searchKnowledge(B, "Bali honeymoon package", 3)).toEqual([]);
  });
});
