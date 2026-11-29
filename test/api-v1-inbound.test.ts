import { describe, expect, it } from "vitest";
import { callRequestSchema, callbackSchema, checkFuture, contactUpsertSchema, mergeFields } from "../src/lib/api/inbound-schemas";
import { EVENT_ALIASES, emitEvent } from "../src/lib/automation/events";
import { AUTOMATION_EVENTS } from "../src/lib/intel/types";

describe("incoming automation API", () => {
  it("validates contact upserts", () => {
    expect(contactUpsertSchema.parse({ phone: "+919876543210", consent: true, fields: { budget: "80 lakh", rooms: 3 } })).toMatchObject({ consent: true });
    expect(contactUpsertSchema.safeParse({ name: "no phone" }).success).toBe(false);
    expect(contactUpsertSchema.safeParse({ phone: "+91987", fields: { "Bad Key": "x" } }).success).toBe(false);
    expect(contactUpsertSchema.safeParse({ phone: "+919876543210", source: "drop table;" }).success).toBe(false);
  });
  it("needs a contactId or phone for a call; mode defaults to queue", () => {
    expect(callRequestSchema.parse({ contactId: 4 }).mode).toBe("queue");
    expect(callRequestSchema.safeParse({ mode: "now" }).success).toBe(false);
    expect(callRequestSchema.safeParse({ phone: "+14155550123", mode: "later" }).success).toBe(false);
    expect(callbackSchema.safeParse({ at: "tomorrow" }).success).toBe(false);
    expect(callbackSchema.safeParse({ at: "2026-12-01T10:00:00+05:30" }).success).toBe(true);
  });
  it("only accepts future times within 90 days", () => {
    const now = new Date("2026-11-30T10:00:00Z");
    expect(checkFuture(new Date("2026-11-30T09:00:00Z"), now)).toMatch(/past/);
    expect(checkFuture(new Date("2027-06-01T10:00:00Z"), now)).toMatch(/90 days/);
    expect(checkFuture(new Date("2026-12-02T10:00:00Z"), now)).toBeNull();
  });
  it("merges lead fields as strings", () => {
    expect(mergeFields({ city: "Pune" }, { budget: 5000000, city: "Mumbai", empty: "  " })).toEqual({ city: "Mumbai", budget: "5000000" });
    expect(mergeFields({ a: "1" }, undefined)).toBeUndefined();
  });
});

describe("event names", () => {
  it("has the master-context events and keeps the old names", () => {
    for (const e of ["call.started", "call.failed", "answer.extracted", "answer.verified", "conversation.answer.extracted", "conversation.verified"]) {
      expect(AUTOMATION_EVENTS).toContain(e);
    }
  });
  it("queues the alias too, so workflows on either name receive it", async () => {
    const created: { event: string; key: string; integrationId: string }[] = [];
    const db = {
      integration: {
        findMany: async ({ where }: { where: { events: { has: string } } }) =>
          where.events.has === "answer.extracted" ? [{ id: "new-flow" }] : where.events.has === "conversation.answer.extracted" ? [{ id: "old-flow" }] : [],
      },
      automationLog: {
        createMany: async ({ data }: { data: { event: string; idempotencyKey: string; integrationId: string }[] }) => {
          created.push(...data.map((d) => ({ event: d.event, key: d.idempotencyKey, integrationId: d.integrationId })));
          return { count: data.length };
        },
      },
    };
    const n = await emitEvent({ id: 1, db: db as never }, "conversation.answer.extracted", { callId: 9 }, "9:budget");
    expect(n).toBe(2);
    expect(created).toEqual([
      { event: "conversation.answer.extracted", key: "conversation.answer.extracted:9:budget", integrationId: "old-flow" },
      { event: "answer.extracted", key: "answer.extracted:9:budget", integrationId: "new-flow" },
    ]);
    expect(EVENT_ALIASES["lead.qualified"]).toBeUndefined();
  });
});
