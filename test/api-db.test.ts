import { afterAll, describe, expect, it } from "vitest";
import { prisma } from "../src/lib/db";
import { forOrg } from "../src/lib/tenant";
import { apiAuth } from "../src/lib/api/auth";
import { ApiError } from "../src/lib/api/errors";
import { createApiToken, revokeApiToken } from "../src/lib/intel-admin/tokens";
import {
  assignToAgents, createQuestionnaire, deleteField, getQuestionnaire, listQuestionnaires, updateQuestionnaire, upsertField,
} from "../src/lib/intel-admin/questionnaires";

/**
 * Real-database test (runs only with TEST_DATABASE_URL — never production): questionnaires and API tokens
 * stay inside their workspace.
 */
const run = Boolean(process.env.TEST_DATABASE_URL);

describe.skipIf(!run)("Conversation Intelligence admin on a real database", () => {
  const ids: number[] = [];
  afterAll(async () => {
    if (ids.length) await prisma.organization.deleteMany({ where: { id: { in: ids } } });
    await prisma.$disconnect();
  });

  async function org(name: string) {
    const stamp = `${Date.now()}${Math.random().toString(36).slice(2, 6)}`;
    const o = await prisma.organization.create({ data: { name, publicKey: `ci${name}${stamp}`.padEnd(20, "x").slice(0, 40), plan: "trial", subscriptionStatus: "trialing", trialEndsAt: new Date(Date.now() + 7 * 86_400_000) } });
    ids.push(o.id);
    return { id: o.id, db: forOrg(o.id) };
  }

  it("creates, edits and isolates questionnaires", async () => {
    const A = await org("A");
    const B = await org("B");
    const q = await createQuestionnaire(A, null, {
      name: "Buyer qualification",
      fields: [
        { key: "intent", label: "Buy or rent", prompt: "Buy or rent?", type: "single_choice", required: true, options: ["Buy", "Rent"] },
        { key: "budget", label: "Budget", prompt: "Your budget?", type: "number", conditions: [{ dependsOnKey: "intent", operator: "equals", value: "Buy" }] },
      ],
      scoring: { rules: [{ fieldKey: "intent", operator: "equals", value: "Buy", points: 30, reason: "Wants to buy" }], thresholds: { hot: 70, warm: 30 } },
    });
    expect(q.fields.map((f) => f.key)).toEqual(["intent", "budget"]);
    expect(q.fields[1].conditions).toEqual([{ dependsOnKey: "intent", operator: "equals", value: "Buy" }]);

    // B can neither see nor change A's questionnaire.
    expect(await getQuestionnaire(B.db, q.id)).toBeNull();
    expect((await listQuestionnaires(B.db)).total).toBe(0);
    await expect(updateQuestionnaire(B, null, q.id, { name: "hacked" })).rejects.toBeInstanceOf(ApiError);

    // A condition on a later question is refused.
    await expect(updateQuestionnaire(A, null, q.id, { fields: [...q.fields].reverse().map(({ id: _i, position: _p, ...f }) => (void _i, void _p, f)) })).rejects.toThrow(/earlier question/);

    // Rename a key in place, then delete it: the key is freed and dependants lose the condition.
    const renamed = await upsertField(A, null, q.id, { id: q.fields[0].id, key: "purpose", label: "Buy or rent", prompt: "Buy or rent?", type: "single_choice", required: true, options: ["Buy", "Rent"] });
    expect(renamed.fields[0]).toMatchObject({ id: q.fields[0].id, key: "purpose" });
    expect(renamed.fields[1].conditions[0].dependsOnKey).toBe("purpose");
    const afterDelete = await deleteField(A, null, q.id, q.fields[0].id);
    expect(afterDelete.fields.map((f) => f.key)).toEqual(["budget"]);
    expect(afterDelete.fields[0].conditions).toEqual([]);
    expect(afterDelete.scoring.rules).toEqual([]);
    const again = await upsertField(A, null, q.id, { key: "purpose", label: "Purpose", prompt: "Why?", type: "short_text" });
    expect(again.fields.map((f) => f.key)).toEqual(["budget", "purpose"]);

    // Agents: only the workspace's own agents can be assigned.
    const agentA = await A.db.agent.create({ data: { name: "Desk", isDefault: true } as never });
    const agentB = await B.db.agent.create({ data: { name: "Other", isDefault: true } as never });
    await assignToAgents(A, null, q.id, [agentA.id]);
    expect((await A.db.agent.findUnique({ where: { id: agentA.id } }))?.questionnaireId).toBe(q.id);
    await expect(assignToAgents(A, null, q.id, [agentB.id])).rejects.toThrow(/does not exist/);
  });

  it("authenticates API tokens by hash, scope and workspace", async () => {
    const A = await org("TA");
    const user = await prisma.user.create({ data: { organizationId: A.id, email: `t${Date.now()}@api.test`, name: "T", role: "SUPER_ADMIN", passwordHash: "x" } });
    const { id, token } = await createApiToken(A, user.id, { name: "n8n", scopes: ["read"] });
    const req = (method = "GET", auth = `Bearer ${token}`) => new Request("http://localhost/api/v1/conversations", { method, headers: { authorization: auth } });

    const ctx = await apiAuth(req());
    expect(ctx).toMatchObject({ orgId: A.id, via: "token", role: "MANAGER", userId: null });
    await expect(apiAuth(req("POST"))).rejects.toMatchObject({ status: 403, code: "insufficient_scope" });
    await expect(apiAuth(req("GET", "Bearer mv_abcdefgh_" + "x".repeat(43)))).rejects.toMatchObject({ status: 401 });
    await expect(apiAuth(req(), { roles: ["SUPER_ADMIN"] })).rejects.toMatchObject({ status: 403 });

    // The plan gate: an expired trial gets 402.
    await prisma.organization.update({ where: { id: A.id }, data: { trialEndsAt: new Date(Date.now() - 1000) } });
    await expect(apiAuth(req())).rejects.toMatchObject({ message: expect.stringMatching(/trial has ended/) });
    await prisma.organization.update({ where: { id: A.id }, data: { trialEndsAt: new Date(Date.now() + 86_400_000) } });

    expect(await revokeApiToken(A, user.id, id)).toBe(true);
    await expect(apiAuth(req())).rejects.toMatchObject({ status: 401 });
  });
});
