import { afterAll, describe, expect, it } from "vitest";
import { prisma } from "../src/lib/db";
import { forOrg } from "../src/lib/tenant";
import { loadOrg } from "../src/lib/org";
import { runTool, type CallRef } from "../src/lib/calls";
import { analyzeCall } from "../src/lib/intel/analyze";
import { currentAnswers, editAnswer } from "../src/lib/intel/answers";
import { loadQuestionnaire } from "../src/lib/intel/questionnaire";

/**
 * Real database (runs only with TEST_DATABASE_URL). A call to an agent with a questionnaire: answers recorded
 * live through the record_answer tool, then the post-call analysis verifies them against the transcript,
 * marks the unanswered required question as failed (never invented) and scores the lead.
 */
const run = Boolean(process.env.TEST_DATABASE_URL);

describe.skipIf(!run)("conversation intelligence on a real database", () => {
  const ids: number[] = [];
  afterAll(async () => {
    if (ids.length) await prisma.organization.deleteMany({ where: { id: { in: ids } } });
    await prisma.$disconnect();
  });

  it("records live answers, verifies them after the call and never invents missing ones", async () => {
    const stamp = Date.now();
    const o = await prisma.organization.create({ data: { name: "CI test", industry: "real_estate", publicKey: `ci${stamp}`.padEnd(20, "x") } });
    ids.push(o.id);
    const db = forOrg(o.id);
    await db.settings.create({ data: { businessName: "CI test", timezone: "Asia/Kolkata", defaultCountry: "+91" } as never });
    const q = await db.questionnaire.create({ data: { name: "Buyer", scoring: { rules: [{ fieldKey: "budget", operator: "gt", value: "5000000", points: 20, reason: "Budget above 50 lakh" }], thresholds: { hot: 70, warm: 40 } } } as never });
    const fields = [
      { key: "intent", label: "Buy / rent", prompt: "Buy or rent?", type: "single_choice", required: true, options: ["Buy", "Rent"], position: 0 },
      { key: "budget", label: "Budget", prompt: "Budget?", type: "number", required: true, position: 1 },
      { key: "location", label: "Location", prompt: "Where?", type: "location", required: true, position: 2 },
    ];
    for (const f of fields) await db.questionnaireField.create({ data: { ...f, questionnaireId: q.id } as never });
    const agent = await db.agent.create({ data: { name: "Sales", industry: "real_estate", agentName: "Riya", isDefault: true, vapiAssistantId: `asst-ci-${stamp}`, questionnaireId: q.id } as never });
    const org = (await loadOrg(o.id))!;
    const staff = await db.user.create({ data: { email: `ci-staff-${stamp}@example.test`, name: "Staff", role: "MANAGER", passwordHash: "x" } as never });

    const ref: CallRef = { provider: "vapi", externalId: `ci-${stamp}`, direction: "INBOUND", customerNumber: "+919800011122", assistantId: agent.vapiAssistantId };
    const say = async (args: Record<string, unknown>) => JSON.parse(await runTool(org, ref, "record_answer", args));
    expect(await say({ field_key: "intent", answer: "mujhe flat kharidna hai", value: "Buy", confidence: 0.9 })).toMatchObject({ saved: true, status: "extracted" });
    expect(await say({ field_key: "budget", answer: "around 80 lakh", value: "8000000" })).toMatchObject({ saved: true });
    // Invalid value: the agent is told to ask again; nothing invented.
    const bad = await say({ field_key: "budget", answer: "not sure yet" , value: "not sure" });
    expect(bad).toMatchObject({ saved: false, status: "needs_clarification" });
    expect(await say({ field_key: "budget", answer: "80 lakh tak", value: "8000000" })).toMatchObject({ saved: true });
    expect(await say({ field_key: "unknown", answer: "x" })).toMatchObject({ saved: false });

    const call = await db.call.findUnique({ where: { externalId: ref.externalId }, include: { analysis: true } });
    expect(call?.agentId).toBe(agent.id);
    expect(call?.analysis?.status).toBe("live");
    // History kept: 3 budget rows, only the newest is current.
    expect(await db.extractedAnswer.count({ where: { callId: call!.id, fieldKey: "budget" } })).toBe(3);
    expect((await currentAnswers(db, call!.id)).map((a) => `${a.fieldKey}:${a.status}`).sort()).toEqual(["budget:extracted", "intent:extracted"]);
    expect(await db.callEvent.count({ where: { callId: call!.id, type: "answer" } })).toBe(4);

    // The call ends: transcript saved (only the end-of-call path sets endedAt).
    const lines = [
      ["assistant", "Hello, are you looking to buy or rent?"], ["user", "haan, mujhe flat kharidna hai"],
      ["assistant", "What budget do you have in mind?"], ["user", "budget 80 lakh tak hai, I am very interested"],
    ];
    await db.callMessage.createMany({ data: lines.map(([role, text], i) => ({ callId: call!.id, seq: i + 1, role, text })) });
    await db.call.update({ where: { id: call!.id }, data: { endedAt: new Date(), status: "ended" } });
    await analyzeCall(org, call!.id);
    await analyzeCall(org, call!.id); // idempotent

    const after = await currentAnswers(db, call!.id);
    const by = Object.fromEntries(after.map((a) => [a.fieldKey, a]));
    expect(by.intent.status).toBe("verified");
    expect(by.budget.status).toBe("verified");
    expect(by.budget.normalizedValue).toBe(8_000_000);
    expect(by.location.status).toBe("failed"); // required, never answered, never invented
    expect(by.location.originalText).toBe("");
    expect(await db.extractedAnswer.count({ where: { callId: call!.id, fieldKey: "location" } })).toBe(1);

    const analysis = await db.callAnalysis.findUnique({ where: { callId: call!.id } });
    expect(analysis).toMatchObject({ status: "analyzed", requiredAnswered: 2, requiredTotal: 3, interestLevel: "high", source: "rules" });
    expect((analysis!.scoreReasons as { reason: string }[]).map((r) => r.reason)).toEqual(expect.arrayContaining(["Budget above 50 lakh", "2 of 3 required questions answered"]));
    expect(analysis!.nextAction).toMatch(/Location/);

    // Staff correct an answer: new version, old one kept.
    const def = await loadQuestionnaire(db, q.id);
    expect(def?.fields).toHaveLength(3);
    const corrected = await editAnswer({ id: o.id, db }, by.budget.id, staff.id, { value: "75 lakh" });
    expect(corrected).toMatchObject({ status: "verified", source: "manual", normalizedValue: 7_500_000 });
    expect((await db.extractedAnswer.findUnique({ where: { id: by.budget.id } }))?.supersededById).toBe(corrected.id);
    await expect(editAnswer({ id: o.id, db }, by.budget.id, staff.id, { value: "1" })).rejects.toThrow(/newer version/);

    // Another workspace sees none of it.
    const other = await prisma.organization.create({ data: { name: "Other", publicKey: `ciB${stamp}`.padEnd(20, "x") } });
    ids.push(other.id);
    expect(await forOrg(other.id).extractedAnswer.count()).toBe(0);
    expect(await loadQuestionnaire(forOrg(other.id), q.id)).toBeNull();
  });
});
