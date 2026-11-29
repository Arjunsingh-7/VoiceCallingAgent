import "server-only";
import type { AutomationEvent } from "../intel/types";
import type { TenantDb } from "../tenant";

/**
 * Event outbox. emitEvent() writes one AutomationLog row (status "queued") for every active integration of
 * the workspace that subscribes to the event. Rows are unique per (integration, idempotencyKey), so the
 * same event is never queued twice. Delivery (n8n / webhook / Google Sheets), retries and logs are handled
 * by processAutomationQueue() in ./deliver.ts, run right after the request and by the cron tick.
 *
 * Some events also go out under a second, shorter name (`conversation.answer.extracted` → `answer.extracted`,
 * `conversation.verified` → `answer.verified`), so workflows built on either name keep working.
 */
export const EVENT_ALIASES: Partial<Record<AutomationEvent, AutomationEvent>> = {
  "conversation.answer.extracted": "answer.extracted",
  "conversation.verified": "answer.verified",
};

export async function emitEvent(
  org: { id: number; db: TenantDb },
  event: AutomationEvent,
  payload: Record<string, unknown>,
  idempotencyKey: string,
): Promise<number> {
  const alias = EVENT_ALIASES[event];
  const own = await queue(org, event, payload, idempotencyKey);
  return alias ? own + (await queue(org, alias, payload, idempotencyKey)) : own;
}

async function queue(org: { id: number; db: TenantDb }, event: AutomationEvent, payload: Record<string, unknown>, idempotencyKey: string) {
  const integrations = await org.db.integration.findMany({ where: { active: true, deletedAt: null, events: { has: event } }, select: { id: true } });
  let queued = 0;
  for (const i of integrations) {
    const body = { event, id: idempotencyKey, occurredAt: new Date().toISOString(), data: payload };
    const res = await org.db.automationLog.createMany({
      data: [{ integrationId: i.id, event, idempotencyKey: `${event}:${idempotencyKey}`.slice(0, 160), payload: JSON.parse(JSON.stringify(body)) }] as never,
      skipDuplicates: true,
    });
    queued += res.count;
  }
  return queued;
}
