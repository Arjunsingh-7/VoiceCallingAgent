import { afterAll, describe, expect, it } from "vitest";
import { prisma } from "../src/lib/db";
import { ingestText, knowledgeDigest, searchKnowledge } from "../src/lib/knowledge/search";
import { forOrg } from "../src/lib/tenant";

/** Real Postgres only (TEST_DATABASE_URL); never production. */
const run = Boolean(process.env.TEST_DATABASE_URL);

describe.skipIf(!run)("knowledge on a real database", () => {
  const ids: number[] = [];
  afterAll(async () => {
    if (ids.length) await prisma.organization.deleteMany({ where: { id: { in: ids } } });
    await prisma.$disconnect();
  });

  it("reports upload quality, spots copies and builds a digest for small knowledge bases", async () => {
    const o = await prisma.organization.create({ data: { name: "KB test", publicKey: `kb${Date.now()}`.padEnd(20, "x") } });
    ids.push(o.id);
    const org = { id: o.id, db: forOrg(o.id) };
    const faq = "## What are your hours?\nWe are open 9 am to 7 pm.\n\n## Do you deliver?\nYes, free delivery above 500 rupees.\n\n## Where are you?\nShop 4, MG Road, Pune.";
    const first = await ingestText(org, { title: "Shop FAQ", category: "faq", text: faq, kind: "md" });
    expect(first.quality).toMatchObject({ passages: 3, headings: 3, selfTest: { asked: 3, found: 3 }, warnings: [] });
    const again = await ingestText(org, { title: "Shop FAQ copy", category: "faq", text: faq, kind: "md" });
    expect(again.quality.warnings[0]).toMatch(/copy of "Shop FAQ"/);

    const digest = await knowledgeDigest(org, null);
    expect(digest).toContain("## Shop FAQ");
    expect(digest).toContain("### Do you deliver?\nYes, free delivery above 500 rupees.");
    expect(await knowledgeDigest(org, null, 100)).toBeNull();

    // Reworded + Hinglish questions still reach the right passage.
    expect((await searchKnowledge(org, "delivery free hai kya?", 1))[0]?.heading).toBe("Do you deliver?");
    expect((await searchKnowledge(org, "shop ka address", 1))[0]?.heading).toBe("Where are you?");
  });
});
