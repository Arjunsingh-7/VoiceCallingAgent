"use server";

import { revalidatePath } from "next/cache";
import { LLM_PROVIDERS, connectionById, isLlmProvider, type PlainColumn, type SecretColumn } from "@/lib/ai/providers";
import { testConnection, type TestResult } from "@/lib/ai/test-keys";
import { audit } from "@/lib/audit";
import { requireUser } from "@/lib/auth/guard";
import { encrypt } from "@/lib/crypto";
import { connectionValues } from "@/lib/ai/connection-values";
import { llmKey, loadOrg, orgKeys } from "@/lib/org";
import { ADMINS } from "@/lib/roles";
import { getSettings } from "@/lib/settings";
import type { ActionState } from "../actions";

const ok = (msg: string): ActionState => ({ ok: msg, at: Date.now() });
const fail = (msg: string): ActionState => ({ error: msg, at: Date.now() });
const str = (fd: FormData, k: string, max = 500) => String(fd.get(k) ?? "").trim().slice(0, max);

/** Formats of the non-secret ids (secrets are only checked for length and spaces). */
const PLAIN_FORMAT: Record<PlainColumn, { re: RegExp; msg: string }> = {
  vapiPublicKey: { re: /^[A-Za-z0-9_-]{8,80}$/, msg: "The Vapi public key has letters, numbers and dashes only." },
  twilioAccountSid: { re: /^AC[0-9a-fA-F]{32}$/, msg: "The Twilio Account SID starts with AC followed by 32 letters/numbers." },
  vonageApiKey: { re: /^[A-Za-z0-9]{4,40}$/, msg: "The Vonage API key has letters and numbers only." },
};

/**
 * Save (or remove) one provider's keys. Secrets are write-only: an empty field keeps the saved key, and the
 * value is stored AES-256-GCM encrypted. Admins only; the audit log records which fields changed, never values.
 */
export async function saveConnection(_p: ActionState, fd: FormData): Promise<ActionState> {
  const user = await requireUser(ADMINS);
  const conn = connectionById(str(fd, "connection", 40));
  if (!conn) return fail("Unknown provider.");
  const remove = str(fd, "intent", 10) === "remove";
  const data: Partial<Record<SecretColumn | PlainColumn, string | null>> = {};
  const changed: string[] = [];
  for (const f of conn.fields) {
    if (remove) {
      data[f.column] = null;
      changed.push(f.name);
      continue;
    }
    const v = str(fd, f.name, 400);
    if (f.secret) {
      if (!v) continue;
      if (v.length < 8 || /\s/.test(v)) return fail(`${f.label}: paste the full key (no spaces).`);
      data[f.column] = encrypt(v);
      changed.push(f.name);
    } else {
      const fmt = PLAIN_FORMAT[f.column as PlainColumn];
      if (v && fmt && !fmt.re.test(v)) return fail(fmt.msg);
      data[f.column] = v || null;
      changed.push(f.name);
    }
  }
  if (!changed.length) return fail("Paste a key to save.");
  await user.db.settings.update({ where: { organizationId: user.orgId }, data });
  // Removing the key of the analysis provider switches analysis back to automatic.
  if (remove && isLlmProvider(conn.id)) {
    await user.db.settings.updateMany({ where: { organizationId: user.orgId, analysisProvider: conn.id }, data: { analysisProvider: null } });
  }
  await audit(user.orgId, user.id, remove ? "connections.remove" : "connections.save", "Settings", user.orgId, { provider: conn.id, fields: changed });
  revalidatePath("/app/connections");
  revalidatePath("/app/settings");
  return ok(remove ? `${conn.label} keys removed.` : `${conn.label} saved (encrypted). Press Test to check it.`);
}

const lastTest = new Map<string, number>();

/** "Test": one cheap read-only request to the provider with the saved key. */
export async function runConnectionTest(id: string): Promise<TestResult> {
  const user = await requireUser(ADMINS);
  const conn = connectionById(String(id).slice(0, 40));
  if (!conn?.testable) return { ok: false, message: "No test is available for this provider." };
  // At most one test per provider every 3 seconds per workspace (double clicks, scripted abuse).
  const k = `${user.orgId}:${conn.id}`;
  const now = Date.now();
  if (now - (lastTest.get(k) ?? 0) < 3000) return { ok: false, message: "Please wait a moment before testing again." };
  lastTest.set(k, now);
  const org = await loadOrg(user.orgId);
  if (!org) return { ok: false, message: "Workspace not found." };
  const result = await testConnection(conn.id, connectionValues(orgKeys(org, await getSettings(user.orgId))));
  await audit(user.orgId, user.id, "connections.test", "Settings", user.orgId, { provider: conn.id, ok: result.ok });
  return result;
}

/** Which AI provider (with the workspace's own key) reads transcripts after calls. "" = automatic. */
export async function saveAnalysisProvider(_p: ActionState, fd: FormData): Promise<ActionState> {
  const user = await requireUser(ADMINS);
  const v = str(fd, "analysisProvider", 20);
  if (v && !isLlmProvider(v)) return fail("Choose a provider from the list.");
  if (v) {
    const org = await loadOrg(user.orgId);
    if (!org || !llmKey(orgKeys(org, await getSettings(user.orgId)), v)) return fail(`Save a ${LLM_PROVIDERS[v as keyof typeof LLM_PROVIDERS].label} key first.`);
  }
  await user.db.settings.update({ where: { organizationId: user.orgId }, data: { analysisProvider: v || null } });
  await audit(user.orgId, user.id, "connections.analysis_provider", "Settings", user.orgId, { provider: v || "auto" });
  revalidatePath("/app/connections");
  return ok(v ? `Post-call analysis now uses ${LLM_PROVIDERS[v as keyof typeof LLM_PROVIDERS].label}.` : "Post-call analysis is automatic.");
}
