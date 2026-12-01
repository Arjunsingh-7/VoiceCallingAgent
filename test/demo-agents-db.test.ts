import { afterAll, describe, expect, it } from "vitest";
import { prisma } from "../src/lib/db";
import { loadOrg } from "../src/lib/org";
import { installDemoAgents, demoAgentStatus } from "../src/lib/demo-agents";
import { DEMO_INDUSTRIES, DEMO_PROFILES } from "../src/lib/demo-content";
import { agentSettings } from "../src/lib/agents";
import { ingestText, knowledgeDigest, searchKnowledge } from "../src/lib/knowledge/search";

/** Permanent website demo bots on a real Postgres (only when TEST_DATABASE_URL is set). */
const run = Boolean(process.env.TEST_DATABASE_URL);

describe.skipIf(!run)("website demo bots on a real database", () => {
  const ids: number[] = [];
  afterAll(async () => {
    if (ids.length) await prisma.organization.deleteMany({ where: { id: { in: ids } } });
    await prisma.$disconnect();
  });

  it("saves one trained agent per brand, keeps the owner's edits and reads only its own knowledge", async () => {
    const stamp = Date.now();
    const owner = await prisma.organization.create({ data: { name: `Demo owner ${stamp}`, publicKey: `do${stamp}`.padEnd(20, "x"), usePlatformKeys: true } });
    const customer = await prisma.organization.create({ data: { name: `Demo cust ${stamp}`, publicKey: `dc${stamp}`.padEnd(20, "x") } });
    ids.push(owner.id, customer.id);
    const org = (await loadOrg(owner.id))!;

    // A customer workspace can never hold the demo bots.
    await expect(installDemoAgents((await loadOrg(customer.id))!)).rejects.toThrow();

    const first = await installDemoAgents(org);
    expect(first.created).toBe(DEMO_INDUSTRIES.length);
    expect(first.trained).toBe(DEMO_INDUSTRIES.length);
    const agents = await org.db.agent.findMany({ where: { isDemo: true } });
    expect(agents).toHaveLength(DEMO_INDUSTRIES.length);

    // The owner's shared document must not leak into a demo brand's knowledge.
    await ingestText({ id: org.id, db: org.db }, { title: "Owner pricing", category: "faq", text: "## Secret plan\nOwner-only zebra pricing.", kind: "md" });
    const re = agents.find((a) => a.industry === "real_estate")!;
    const digest = await knowledgeDigest({ id: org.id, db: org.db }, re.id, 12_000, true);
    expect(digest).toContain("Nestvara Greens");
    expect(digest).not.toContain("zebra");
    expect((await searchKnowledge({ id: org.id, db: org.db }, "zebra pricing", 3, re.id, true)).some((h) => /zebra/i.test(h.text))).toBe(false);
    expect((await searchKnowledge({ id: org.id, db: org.db }, "zebra pricing", 3, re.id, false)).some((h) => /zebra/i.test(h.text))).toBe(true);
    expect(agentSettings(re, { businessName: "MultiVoice", timezone: "Asia/Kolkata", followUpHours: 24 }).businessName).toBe(DEMO_PROFILES.real_estate.business);

    // Owner trains a bot further and renames it: running again keeps both, creates nothing new.
    await ingestText({ id: org.id, db: org.db }, { title: "New launch", category: "faq", text: "## New project\nNestvara Lakeside opens in 2028.", kind: "md", agentId: re.id });
    await org.db.agent.update({ where: { id: re.id }, data: { agentName: "Riya K" } });
    const again = await installDemoAgents(org);
    expect(again).toMatchObject({ created: 0, trained: 0, kept: DEMO_INDUSTRIES.length });
    expect((await org.db.agent.findUnique({ where: { id: re.id } }))?.agentName).toBe("Riya K");
    expect(await knowledgeDigest({ id: org.id, db: org.db }, re.id, 12_000, true)).toContain("Nestvara Lakeside");

    // Reset restores the built-in FAQ once, the extra document stays.
    await installDemoAgents(org, { reset: true });
    expect(await org.db.knowledgeDocument.count({ where: { agentId: re.id } })).toBe(2);

    const status = await demoAgentStatus(org);
    expect(status.every((s) => s.agentId && s.documents > 0 && !s.connected)).toBe(true);
    // Nothing reached the customer workspace.
    expect(await prisma.agent.count({ where: { organizationId: customer.id } })).toBe(0);
  });
});
