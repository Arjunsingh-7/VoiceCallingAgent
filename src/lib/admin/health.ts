import "server-only";
import { prisma } from "../db";
import { scrub } from "../ops";
import { HEALTH_RANGES, type HealthRange } from "./privacy";

/**
 * Support & Health for the platform owner: backend FAULTS per workspace, never customer content.
 * What is read: fault logs (already scrubbed), call outcome / ended reason / direction / length / time,
 * delivery status codes and error lines, provider rest states, number and agent setup status.
 * What is never read: transcripts, recordings, contacts, caller phone numbers, extracted answers, automation
 * payloads, export files. Every free-text error from a third party is scrubbed again before display.
 */

const clean = (s: string | null | undefined) => (s ? scrub(s) : null);

export type HealthFilter = { range: HealthRange; area: string | null; orgId: number | null };

export async function healthOverview(f: HealthFilter) {
  const since = new Date(Date.now() - HEALTH_RANGES[f.range]);
  const now = new Date();
  const orgWhere = f.orgId ? { organizationId: f.orgId } : {};
  const opsWhere = { createdAt: { gte: since }, ...orgWhere, ...(f.area ? { area: f.area } : {}) };

  const [byArea, byOrgOps, latest, callsByOrg, failedByOrg, reasons, deliveryByOrg, integrations, resting, numbers, idleAgents, analysisFails, exportFails] = await Promise.all([
    prisma.opsEvent.groupBy({ by: ["area"], where: opsWhere, _count: true }),
    prisma.opsEvent.groupBy({ by: ["organizationId"], where: opsWhere, _count: true }),
    prisma.opsEvent.findMany({ where: opsWhere, orderBy: { createdAt: "desc" }, take: 60, select: { id: true, organizationId: true, area: true, level: true, message: true, callId: true, createdAt: true } }),
    prisma.call.groupBy({ by: ["organizationId"], where: { startedAt: { gte: since }, ...orgWhere }, _count: true }),
    prisma.call.groupBy({ by: ["organizationId"], where: { startedAt: { gte: since }, outcome: "FAILED", ...orgWhere }, _count: true }),
    prisma.call.groupBy({ by: ["organizationId", "endedReason"], where: { startedAt: { gte: since }, outcome: "FAILED", ...orgWhere }, _count: true }),
    prisma.automationLog.groupBy({ by: ["organizationId", "status"], where: { updatedAt: { gte: since }, status: { in: ["failed", "retrying"] }, ...orgWhere }, _count: true }),
    prisma.integration.findMany({
      where: { deletedAt: null, lastFailureAt: { gte: since }, ...orgWhere },
      select: { id: true, organizationId: true, type: true, name: true, lastError: true, lastFailureAt: true, lastSuccessAt: true },
      orderBy: { lastFailureAt: "desc" },
      take: 50,
    }),
    prisma.providerState.findMany({
      where: { ...orgWhere, OR: [{ cooldownUntil: { gt: now } }, { lastErrorAt: { gte: since } }] },
      select: { organizationId: true, provider: true, cooldownUntil: true, lastError: true, lastErrorKind: true, lastErrorAt: true, failures: true },
      orderBy: { lastErrorAt: "desc" },
      take: 50,
    }),
    prisma.phoneNumber.findMany({
      where: { status: { not: "active" }, ...orgWhere },
      select: { id: true, organizationId: true, provider: true, number: true, label: true, status: true, lastError: true, updatedAt: true },
      orderBy: { updatedAt: "desc" },
      take: 50,
    }),
    prisma.agent.findMany({ where: { active: true, vapiAssistantId: null, ...orgWhere }, select: { id: true, organizationId: true, name: true }, take: 100 }),
    prisma.callAnalysis.groupBy({ by: ["organizationId"], where: { status: "failed", createdAt: { gte: since }, ...orgWhere }, _count: true }),
    prisma.exportJob.groupBy({ by: ["organizationId"], where: { status: "failed", createdAt: { gte: since }, ...orgWhere }, _count: true }),
  ]);

  const ids = new Set<number>();
  for (const r of [...byOrgOps, ...latest, ...callsByOrg, ...deliveryByOrg, ...integrations, ...resting, ...numbers, ...idleAgents, ...analysisFails, ...exportFails]) {
    if (r.organizationId) ids.add(r.organizationId);
  }
  const orgs = ids.size ? await prisma.organization.findMany({ where: { id: { in: [...ids] } }, select: { id: true, name: true } }) : [];
  const name = new Map(orgs.map((o) => [o.id, o.name]));

  // One row per workspace with anything to look at.
  type Row = { orgId: number; name: string; faults: number; calls: number; failed: number; reasons: { reason: string; count: number }[]; deliveryFailed: number; deliveryRetrying: number; analysisFailed: number; exportFailed: number; idleAgents: number };
  const rows = new Map<number, Row>();
  const row = (orgId: number) => {
    let r = rows.get(orgId);
    if (!r) {
      r = { orgId, name: name.get(orgId) ?? `Workspace #${orgId}`, faults: 0, calls: 0, failed: 0, reasons: [], deliveryFailed: 0, deliveryRetrying: 0, analysisFailed: 0, exportFailed: 0, idleAgents: 0 };
      rows.set(orgId, r);
    }
    return r;
  };
  for (const o of byOrgOps) if (o.organizationId) row(o.organizationId).faults = o._count;
  for (const c of callsByOrg) row(c.organizationId).calls = c._count;
  for (const c of failedByOrg) row(c.organizationId).failed = c._count;
  for (const r of reasons) row(r.organizationId).reasons.push({ reason: r.endedReason ?? "unknown", count: r._count });
  for (const d of deliveryByOrg) {
    if (d.status === "failed") row(d.organizationId).deliveryFailed += d._count;
    else row(d.organizationId).deliveryRetrying += d._count;
  }
  for (const a of analysisFails) row(a.organizationId).analysisFailed = a._count;
  for (const e of exportFails) row(e.organizationId).exportFailed = e._count;
  for (const a of idleAgents) row(a.organizationId).idleAgents++;
  for (const r of rows.values()) r.reasons.sort((a, b) => b.count - a.count);
  const workspaces = [...rows.values()]
    .filter((r) => r.faults || r.failed || r.deliveryFailed || r.deliveryRetrying || r.analysisFailed || r.exportFailed || r.idleAgents)
    .sort((a, b) => b.faults + b.failed + b.deliveryFailed - (a.faults + a.failed + a.deliveryFailed));

  return {
    since,
    areas: byArea.map((a) => ({ area: a.area, count: a._count })).sort((a, b) => b.count - a.count),
    totalFaults: byArea.reduce((s, a) => s + a._count, 0),
    platformFaults: byOrgOps.find((o) => o.organizationId === null)?._count ?? 0,
    latest: latest.map((e) => ({ ...e, message: scrub(e.message), orgName: e.organizationId ? name.get(e.organizationId) ?? `#${e.organizationId}` : "Platform" })),
    workspaces,
    integrations: integrations.map((i) => ({ ...i, lastError: clean(i.lastError), orgName: name.get(i.organizationId) ?? `#${i.organizationId}` })),
    resting: resting.map((p) => ({ ...p, lastError: clean(p.lastError), resting: Boolean(p.cooldownUntil && p.cooldownUntil > now), orgName: name.get(p.organizationId) ?? `#${p.organizationId}` })),
    numbers: numbers.map((n) => ({ ...n, lastError: clean(n.lastError), orgName: name.get(n.organizationId) ?? `#${n.organizationId}` })),
    idleAgents: idleAgents.map((a) => ({ ...a, orgName: name.get(a.organizationId) ?? `#${a.organizationId}` })),
  };
}

/** The same facts for one workspace (Admin → workspace → Health). */
export async function workspaceHealth(orgId: number, range: HealthRange) {
  const since = new Date(Date.now() - HEALTH_RANGES[range]);
  const [ops, failedCalls, totalCalls, reasons, deliveries, integrations, providers, analysisFailed, exportFailed] = await Promise.all([
    prisma.opsEvent.findMany({ where: { organizationId: orgId, createdAt: { gte: since } }, orderBy: { createdAt: "desc" }, take: 30, select: { id: true, area: true, level: true, message: true, callId: true, createdAt: true } }),
    // Faults only: time, direction, length and the provider's ended reason. No numbers, names or content.
    prisma.call.findMany({
      where: { organizationId: orgId, startedAt: { gte: since }, outcome: "FAILED" },
      orderBy: { startedAt: "desc" },
      take: 25,
      select: { id: true, startedAt: true, direction: true, durationSec: true, endedReason: true, isTest: true },
    }),
    prisma.call.count({ where: { organizationId: orgId, startedAt: { gte: since } } }),
    prisma.call.groupBy({ by: ["endedReason"], where: { organizationId: orgId, startedAt: { gte: since }, outcome: "FAILED" }, _count: true }),
    prisma.automationLog.groupBy({ by: ["integrationId", "status"], where: { organizationId: orgId, updatedAt: { gte: since }, status: { in: ["failed", "retrying"] } }, _count: true }),
    prisma.integration.findMany({ where: { organizationId: orgId, deletedAt: null }, select: { id: true, type: true, name: true, active: true, lastError: true, lastFailureAt: true, lastSuccessAt: true } }),
    prisma.providerState.findMany({ where: { organizationId: orgId }, select: { provider: true, cooldownUntil: true, lastError: true, lastErrorKind: true, lastErrorAt: true, lastOkAt: true, failures: true } }),
    prisma.callAnalysis.count({ where: { organizationId: orgId, status: "failed", createdAt: { gte: since } } }),
    prisma.exportJob.count({ where: { organizationId: orgId, status: "failed", createdAt: { gte: since } } }),
  ]);
  const counts = new Map<string, { failed: number; retrying: number }>();
  for (const d of deliveries) {
    const c = counts.get(d.integrationId) ?? { failed: 0, retrying: 0 };
    if (d.status === "failed") c.failed += d._count;
    else c.retrying += d._count;
    counts.set(d.integrationId, c);
  }
  const now = new Date();
  return {
    since,
    ops: ops.map((e) => ({ ...e, message: scrub(e.message) })),
    failedCalls,
    totalCalls,
    failedTotal: reasons.reduce((s, r) => s + r._count, 0),
    reasons: reasons.map((r) => ({ reason: r.endedReason ?? "unknown", count: r._count })).sort((a, b) => b.count - a.count),
    integrations: integrations.map((i) => ({ ...i, lastError: clean(i.lastError), failed: counts.get(i.id)?.failed ?? 0, retrying: counts.get(i.id)?.retrying ?? 0 })),
    providers: providers.map((p) => ({ ...p, lastError: clean(p.lastError), resting: Boolean(p.cooldownUntil && p.cooldownUntil > now) })),
    analysisFailed,
    exportFailed,
  };
}
