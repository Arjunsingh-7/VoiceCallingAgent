"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { ZodError } from "zod";
import { ApiError } from "@/lib/api/errors";
import { requireUser } from "@/lib/auth/guard";
import { PlanRequiredError, requireEntitlement } from "@/lib/billing/entitlement";
import {
  createFromTemplate, createQuestionnaire, deleteField, deleteQuestionnaire, duplicateQuestionnaire, moveField, updateQuestionnaire, upsertField,
} from "@/lib/intel-admin/questionnaires";
import { TEMPLATES } from "@/lib/intel/templates";
import { MANAGERS } from "@/lib/roles";

export type BuilderState = { ok?: string; error?: string; at?: number } | undefined;

const done = (msg: string): BuilderState => ({ ok: msg, at: Date.now() });
const failed = (e: unknown): BuilderState => {
  if (e instanceof ApiError || e instanceof PlanRequiredError) return { error: e.message, at: Date.now() };
  if (e instanceof ZodError) return { error: e.issues.map((i) => `${i.path.length ? `${i.path.join(".")}: ` : ""}${i.message}`).slice(0, 3).join(" · "), at: Date.now() };
  console.error("[question builder]", e instanceof Error ? e.message : e);
  return { error: "Could not save. Please try again.", at: Date.now() };
};
const uuid = (v: FormDataEntryValue | null) => {
  const s = String(v ?? "");
  if (!/^[0-9a-f-]{36}$/i.test(s)) throw new ApiError(400, "bad_request", "Invalid id");
  return s;
};
const json = (v: FormDataEntryValue | null) => {
  try {
    return JSON.parse(String(v ?? "null"));
  } catch {
    throw new ApiError(400, "bad_request", "The form data could not be read.");
  }
};

async function ctx() {
  const user = await requireUser(MANAGERS);
  await requireEntitlement(user.orgId, "intelligence");
  return { user, org: { id: user.orgId, db: user.db } };
}

const refresh = (id?: string) => {
  revalidatePath("/app/intelligence/questionnaires");
  if (id) revalidatePath(`/app/intelligence/questionnaires/${id}`);
};

export async function createQuestionnaireAction(_p: BuilderState, fd: FormData): Promise<BuilderState> {
  let id: string;
  try {
    const { user, org } = await ctx();
    const q = await createQuestionnaire(org, user.id, { name: String(fd.get("name") ?? ""), description: String(fd.get("description") ?? "") || null, fields: [] });
    id = q.id;
  } catch (e) {
    return failed(e);
  }
  refresh();
  redirect(`/app/intelligence/questionnaires/${id}?created=1`);
}

export async function createFromTemplateAction(_p: BuilderState, fd: FormData): Promise<BuilderState> {
  let id: string;
  try {
    const { user, org } = await ctx();
    const templateId = String(fd.get("templateId") ?? "");
    const t = TEMPLATES.find((x) => x.id === templateId);
    if (t) id = (await createFromTemplate(org, user.id, t)).id;
    // A template saved in this workspace (a questionnaire marked isTemplate): copy it.
    else if (/^[0-9a-f-]{36}$/i.test(templateId)) id = (await duplicateQuestionnaire(org, user.id, templateId, { name: undefined })).id;
    else return { error: "Choose a template.", at: Date.now() };
  } catch (e) {
    return failed(e);
  }
  refresh();
  redirect(`/app/intelligence/questionnaires/${id}?created=1`);
}

export async function saveDetailsAction(_p: BuilderState, fd: FormData): Promise<BuilderState> {
  try {
    const { user, org } = await ctx();
    const id = uuid(fd.get("id"));
    await updateQuestionnaire(org, user.id, id, { name: String(fd.get("name") ?? ""), description: String(fd.get("description") ?? "") || null, active: fd.get("active") === "on" });
    refresh(id);
    return done("Saved.");
  } catch (e) {
    return failed(e);
  }
}

export async function saveFieldAction(_p: BuilderState, fd: FormData): Promise<BuilderState> {
  try {
    const { user, org } = await ctx();
    const id = uuid(fd.get("id"));
    await upsertField(org, user.id, id, json(fd.get("field")));
    refresh(id);
    return done("Question saved. Press Connect on the agents that use it to update their live assistant.");
  } catch (e) {
    return failed(e);
  }
}

export async function deleteFieldAction(fd: FormData) {
  const { user, org } = await ctx();
  const id = uuid(fd.get("id"));
  await deleteField(org, user.id, id, uuid(fd.get("fieldId")));
  refresh(id);
}

export async function moveFieldAction(fd: FormData) {
  const { user, org } = await ctx();
  const id = uuid(fd.get("id"));
  try {
    await moveField(org, user.id, id, uuid(fd.get("fieldId")), fd.get("dir") === "up" ? -1 : 1);
  } catch (e) {
    // A move that would put a question before the one it depends on is refused; the page simply stays.
    if (!(e instanceof ApiError)) throw e;
  }
  refresh(id);
}

export async function assignAgentsAction(_p: BuilderState, fd: FormData): Promise<BuilderState> {
  try {
    const { user, org } = await ctx();
    const id = uuid(fd.get("id"));
    const agentIds = fd.getAll("agentId").map(Number).filter((n) => Number.isSafeInteger(n) && n > 0);
    await updateQuestionnaire(org, user.id, id, { agentIds });
    refresh(id);
    revalidatePath("/app/agents");
    return done(agentIds.length ? `Assigned to ${agentIds.length} agent${agentIds.length === 1 ? "" : "s"}. Update your live agents on the Agents page (Activate / Connect) so they ask these questions.` : "No agent uses this questionnaire now.");
  } catch (e) {
    return failed(e);
  }
}

export async function saveScoringAction(_p: BuilderState, fd: FormData): Promise<BuilderState> {
  try {
    const { user, org } = await ctx();
    const id = uuid(fd.get("id"));
    await updateQuestionnaire(org, user.id, id, { scoring: json(fd.get("scoring")) });
    refresh(id);
    return done("Scoring rules saved. They apply to calls analysed from now on.");
  } catch (e) {
    return failed(e);
  }
}

export async function duplicateAction(fd: FormData) {
  const { user, org } = await ctx();
  const q = await duplicateQuestionnaire(org, user.id, uuid(fd.get("id")), { asTemplate: fd.get("asTemplate") === "1" });
  refresh();
  redirect(`/app/intelligence/questionnaires/${q.id}`);
}

export async function deleteQuestionnaireAction(fd: FormData) {
  const { user, org } = await ctx();
  await deleteQuestionnaire(org, user.id, uuid(fd.get("id")));
  refresh();
  redirect("/app/intelligence/questionnaires");
}
