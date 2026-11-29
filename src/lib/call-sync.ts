import "server-only";
import { agentById } from "./agents";
import { readReport } from "./call-logic";
import { ensureCall, fromVapi, onEndOfCall, onStatusUpdate } from "./calls";
import type { Org } from "./org";
import { fetchVapiCall } from "./vapi-call-fetch";
import { chargeCall } from "./wallet";
import { logOps } from "./ops";

/**
 * Pull a call straight from Vapi (GET /call/:id with the workspace's own private key) and save it like the
 * end-of-call webhook would. Used when the webhook cannot reach this app (local testing, a wrong APP_URL,
 * a browser draft test that has no server URL) and to recover a recording link that was missing or expired.
 *
 * Safe to repeat: the call row is keyed by the provider id, the full end-of-call path runs once, and later
 * runs only fill in a missing recording link. fetchVapiCall only returns calls that belong to the workspace,
 * so a workspace can never pull another workspace's call (they share the platform's Vapi account).
 */

export type SyncResult = { status: "missing" | "pending" | "saved"; callId?: number; hasRecording?: boolean; error?: string };

export async function syncVapiCall(org: Org, externalId: string, opts: { agentId?: number | null; webOnly?: boolean } = {}): Promise<SyncResult> {
  const call = await fetchVapiCall(org, externalId);
  if (!call) return { status: "missing", error: "The call could not be found yet." };
  if (opts.webOnly && call.type !== "webCall") return { status: "missing", error: "Not a browser call." };
  const ref = fromVapi(call);
  const row = await ensureCall(org, ref);
  if (!row) return { status: "missing" };

  // A browser draft test has no Vapi assistant id: file it under the agent that was being tested.
  if (opts.agentId && row.direction === "WEB" && row.agentId !== opts.agentId && (await agentById(org, opts.agentId))) {
    await org.db.call.update({ where: { id: row.id }, data: { agentId: opts.agentId } });
  }

  const status = String(call.status ?? "");
  if (status !== "ended") {
    if (status) await onStatusUpdate(org, ref, status);
    return { status: "pending", callId: row.id };
  }
  const report = readReport(call);
  if (!row.endedAt) {
    await onEndOfCall(org, ref, report);
  } else if (report.recordingUrl && report.recordingUrl !== row.recordingUrl) {
    await org.db.call.update({ where: { id: row.id }, data: { recordingUrl: report.recordingUrl } });
  }
  await chargeCall(org, row.id).catch((e) => logOps("wallet", e, { orgId: org.id, callId: row.id }));
  return { status: "saved", callId: row.id, hasRecording: Boolean(report.recordingUrl ?? row.recordingUrl) };
}
