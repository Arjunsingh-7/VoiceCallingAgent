"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { audit } from "@/lib/audit";
import { requireUser } from "@/lib/auth/guard";
import { PlanRequiredError, requireEntitlement } from "@/lib/billing/entitlement";
import { deleteIntegration, IntegrationError, listWorksheets, saveSheetsIntegration, saveWebhookIntegration, testIntegration } from "@/lib/integrations/store";
import { AUTOMATION_EVENTS, type AutomationEvent } from "@/lib/intel/types";
import { ADMINS } from "@/lib/roles";

export type IntegrationState = { ok?: string; error?: string; secret?: string; worksheets?: string[]; at?: number } | undefined;

async function ctx() {
  const user = await requireUser(ADMINS);
  await requireEntitlement(user.orgId, "integrations");
  return { user, org: { id: user.orgId, db: user.db } };
}
const fail = (e: unknown): IntegrationState => {
  if (e instanceof IntegrationError || e instanceof PlanRequiredError) return { error: e.message, at: Date.now() };
  if (e instanceof z.ZodError) return { error: e.issues.map((i) => i.message).slice(0, 3).join(" · "), at: Date.now() };
  console.error("[integrations]", e instanceof Error ? e.message : e);
  return { error: "Could not save the integration. Please try again.", at: Date.now() };
};
const events = (fd: FormData) => fd.getAll("events").map(String).filter((e): e is AutomationEvent => (AUTOMATION_EVENTS as readonly string[]).includes(e));
const optId = (fd: FormData) => {
  const v = String(fd.get("id") ?? "");
  return /^[0-9a-f-]{36}$/i.test(v) ? v : undefined;
};

const WebhookForm = z.object({
  name: z.string().trim().min(1, "Name the integration").max(80),
  url: z.string().trim().url("Enter the full webhook URL (https://…)").max(500),
  events: z.array(z.enum(AUTOMATION_EVENTS)).min(1, "Choose at least one event"),
  mapping: z.record(z.string().max(80), z.string().max(200)).nullable(),
});

export async function saveWebhookAction(_p: IntegrationState, fd: FormData): Promise<IntegrationState> {
  try {
    const { user, org } = await ctx();
    const rawMapping = String(fd.get("mapping") ?? "").trim();
    let mapping: unknown = null;
    if (rawMapping) {
      try {
        mapping = JSON.parse(rawMapping);
      } catch {
        return { error: "Payload mapping must be JSON, e.g. {\"phone\": \"data.contact.phone\"}.", at: Date.now() };
      }
    }
    const f = WebhookForm.parse({ name: fd.get("name"), url: fd.get("url"), events: events(fd), mapping });
    const id = optId(fd);
    const r = await saveWebhookIntegration(org, { id, name: f.name, url: f.url, events: f.events, mapping: f.mapping, active: fd.get("active") === "on", rotateSecret: fd.get("rotateSecret") === "on" });
    await audit(org.id, user.id, id ? "integration.update" : "integration.create", "Integration", r.id, { type: "webhook", events: f.events, rotated: Boolean(r.secret && id) });
    revalidatePath("/app/intelligence/integrations");
    return { ok: r.secret ? "Saved. Copy the signing secret now — it is shown only once." : "Saved.", secret: r.secret, at: Date.now() };
  } catch (e) {
    return fail(e);
  }
}

const SheetsForm = z.object({
  name: z.string().trim().min(1, "Name the integration").max(80),
  auth: z.enum(["service_account", "oauth"]),
  spreadsheet: z.string().trim().min(5, "Paste the Google Sheet link or ID").max(300),
  worksheet: z.string().trim().min(1, "Choose a worksheet").max(100),
  columns: z.array(z.string().max(60)).min(1, "Choose at least one column"),
  events: z.array(z.enum(AUTOMATION_EVENTS)).min(1, "Choose when to sync"),
});

export async function saveSheetsAction(_p: IntegrationState, fd: FormData): Promise<IntegrationState> {
  try {
    const { user, org } = await ctx();
    const f = SheetsForm.parse({ name: fd.get("name"), auth: fd.get("auth"), spreadsheet: fd.get("spreadsheet"), worksheet: fd.get("worksheet"), columns: fd.getAll("columns").map(String), events: events(fd) });
    const id = optId(fd);
    const r = await saveSheetsIntegration(org, { id, name: f.name, auth: f.auth, spreadsheetId: f.spreadsheet, worksheet: f.worksheet, columns: f.columns, events: f.events, active: fd.get("active") === "on" });
    await audit(org.id, user.id, id ? "integration.update" : "integration.create", "Integration", r.id, { type: "google_sheets", columns: f.columns.length });
    revalidatePath("/app/intelligence/integrations");
    return { ok: "Saved. New calls will be written to the sheet (one row per call, updated in place).", at: Date.now() };
  } catch (e) {
    return fail(e);
  }
}

export async function loadWorksheetsAction(_p: IntegrationState, fd: FormData): Promise<IntegrationState> {
  try {
    const { org } = await ctx();
    const auth = z.enum(["service_account", "oauth"]).parse(fd.get("auth"));
    const worksheets = await listWorksheets(org, { integrationId: optId(fd), spreadsheetId: String(fd.get("spreadsheet") ?? ""), auth });
    return worksheets.length ? { ok: `Found ${worksheets.length} worksheet${worksheets.length === 1 ? "" : "s"}.`, worksheets, at: Date.now() } : { error: "No worksheets found in that spreadsheet.", at: Date.now() };
  } catch (e) {
    return fail(e);
  }
}

export async function testIntegrationAction(_p: IntegrationState, fd: FormData): Promise<IntegrationState> {
  try {
    const { user, org } = await ctx();
    const id = optId(fd);
    if (!id) return { error: "Unknown integration.", at: Date.now() };
    const r = await testIntegration(org, id);
    await audit(org.id, user.id, "integration.test", "Integration", id, { ok: r.ok });
    revalidatePath("/app/intelligence/integrations");
    return r.ok ? { ok: r.message, at: Date.now() } : { error: r.message, at: Date.now() };
  } catch (e) {
    return fail(e);
  }
}

export async function deleteIntegrationAction(fd: FormData) {
  const { user, org } = await ctx();
  const id = optId(fd);
  if (!id) return;
  await deleteIntegration(org, id);
  await audit(org.id, user.id, "integration.delete", "Integration", id);
  revalidatePath("/app/intelligence/integrations");
}
