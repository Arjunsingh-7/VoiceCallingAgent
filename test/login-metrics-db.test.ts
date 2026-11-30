import { afterAll, describe, expect, it } from "vitest";
import { prisma } from "../src/lib/db";
import { loginMetricsData, workspaceLoginSummary } from "../src/lib/admin/login-metrics";

/** Login metrics on a real Postgres (only when TEST_DATABASE_URL is set): right counts, no personal data. */
const run = Boolean(process.env.TEST_DATABASE_URL);

describe.skipIf(!run)("admin login metrics on a real database", () => {
  const ids: number[] = [];
  afterAll(async () => {
    if (ids.length) await prisma.organization.deleteMany({ where: { id: { in: ids } } });
    await prisma.$disconnect();
  });

  it("counts customer sign-ins without returning names, e-mails or IPs", async () => {
    const stamp = Date.now();
    const before = await loginMetricsData();
    const org = await prisma.organization.create({ data: { name: `Login metrics ${stamp}`, publicKey: `lm${stamp}`.padEnd(20, "x") } });
    const platform = await prisma.organization.create({ data: { name: `Platform lm ${stamp}`, publicKey: `lp${stamp}`.padEnd(20, "x"), usePlatformKeys: true } });
    ids.push(org.id, platform.id);
    const secretEmail = `private.person.${stamp}@example.test`;
    const ip = "203.0.113.77";
    const now = new Date();
    const [u1] = await Promise.all([
      prisma.user.create({ data: { organizationId: org.id, email: secretEmail, name: "Very Private Name", passwordHash: "x", lastLoginAt: now } }),
      prisma.user.create({ data: { organizationId: org.id, email: `idle.${stamp}@example.test`, name: "Idle", passwordHash: "x" } }),
      prisma.user.create({ data: { organizationId: platform.id, email: `owner.${stamp}@example.test`, name: "Owner", passwordHash: "x", lastLoginAt: now } }),
    ]);
    await prisma.auditLog.createMany({
      data: [
        { organizationId: org.id, userId: u1.id, action: "login", detail: { ip } },
        { organizationId: org.id, userId: u1.id, action: "login.failed", entity: "User", entityId: "emailkey-secret", detail: { ip } },
        { organizationId: platform.id, action: "login", detail: { ip } },
      ],
    });

    const after = await loginMetricsData();
    expect(after.unavailable).toBe(false);
    // Customer users only: the platform owner's own user and sign-in are not counted.
    expect(after.totalUsers - before.totalUsers).toBe(2);
    expect(after.active24h - before.active24h).toBe(1);
    expect(after.logins24h - before.logins24h).toBe(1);
    expect(after.failedLogins24h - before.failedLogins24h).toBe(1);

    const row = after.topWorkspaces.find((w) => w.orgId === org.id);
    if (row) expect(row).toEqual({ orgId: org.id, orgName: org.name, activeUsers7d: 1, totalUsers: 2, loginCount7d: 1, failedLoginCount7d: 1 });
    expect(after.topWorkspaces.some((w) => w.orgId === platform.id)).toBe(false);

    const json = JSON.stringify(after);
    for (const leak of [secretEmail, "Very Private Name", ip, "emailkey-secret", "passwordHash"]) expect(json).not.toContain(leak);

    expect(await workspaceLoginSummary(org.id)).toEqual({ activeUsers7d: 1, logins7d: 1, failedLogins7d: 1 });
    expect(await workspaceLoginSummary(-1)).toEqual({ activeUsers7d: 0, logins7d: 0, failedLogins7d: 0 });
  });
});
