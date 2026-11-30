import { afterAll, describe, expect, it } from "vitest";
import { prisma } from "../src/lib/db";
import { forOrg } from "../src/lib/tenant";

/**
 * Support tickets on a real Postgres (only when TEST_DATABASE_URL is set): a workspace's tenant client sees,
 * changes and counts only its own tickets.
 */
const run = Boolean(process.env.TEST_DATABASE_URL);

describe.skipIf(!run)("support tickets per workspace on a real database", () => {
  const ids: number[] = [];
  afterAll(async () => {
    if (ids.length) await prisma.organization.deleteMany({ where: { id: { in: ids } } });
    await prisma.$disconnect();
  });

  it("keeps workspace A's tenant client away from workspace B's ticket", async () => {
    const stamp = Date.now();
    const a = await prisma.organization.create({ data: { name: "Support A", publicKey: `supA${stamp}`.padEnd(20, "x") } });
    const b = await prisma.organization.create({ data: { name: "Support B", publicKey: `supB${stamp}`.padEnd(20, "x") } });
    ids.push(a.id, b.id);
    const A = forOrg(a.id);
    const B = forOrg(b.id);

    const tb = await B.supportTicket.create({ data: { category: "calls", subject: "B's problem", message: "Only workspace B may read this." } as never });
    expect(tb.organizationId).toBe(b.id);
    expect(tb.status).toBe("open");
    const ta = await A.supportTicket.create({ data: { category: "payment", subject: "A's problem", message: "Workspace A ticket.", organizationId: b.id } as never });
    // A create through A's client always lands in A, even if the data names another workspace.
    expect(ta.organizationId).toBe(a.id);

    expect((await A.supportTicket.findMany()).map((t) => t.subject)).toEqual(["A's problem"]);
    expect(await A.supportTicket.count()).toBe(1);
    expect(await A.supportTicket.findUnique({ where: { id: tb.id } })).toBeNull();
    expect(await A.supportTicket.findFirst({ where: { id: tb.id } })).toBeNull();
    await expect(A.supportTicket.update({ where: { id: tb.id }, data: { subject: "changed" } })).rejects.toThrow();
    expect((await A.supportTicket.updateMany({ where: { id: tb.id }, data: { status: "resolved" } })).count).toBe(0);
    expect((await A.supportTicket.deleteMany({ where: { id: tb.id } })).count).toBe(0);
    // An update cannot move A's ticket into B.
    await A.supportTicket.update({ where: { id: ta.id }, data: { organizationId: b.id } as never });
    expect((await prisma.supportTicket.findUniqueOrThrow({ where: { id: ta.id } })).organizationId).toBe(a.id);

    const stillB = await prisma.supportTicket.findUniqueOrThrow({ where: { id: tb.id } });
    expect(stillB).toMatchObject({ subject: "B's problem", status: "open", organizationId: b.id });
    expect((await B.supportTicket.findMany()).map((t) => t.id)).toEqual([tb.id]);
  });
});
