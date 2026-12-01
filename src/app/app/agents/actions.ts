"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { Prisma } from "@prisma/client";
import { readTransferForm } from "@/lib/transfer-targets";
import { SARVAM_MODELS, SARVAM_SPEAKERS, isLlmProvider, validLlmModel, LLM_PROVIDER_IDS } from "@/lib/ai/providers";
import { MAX_AGENTS, agentTemplate, splitList } from "@/lib/agents";
import { audit } from "@/lib/audit";
import { orgEntitlement, requireEntitlement } from "@/lib/billing/entitlement";
import { withinLimit } from "@/lib/billing/plans";
import { requireUser } from "@/lib/auth/guard";
import { prisma } from "@/lib/db";
import { INDUSTRY_IDS, industryOf } from "@/lib/industries";
import { ingestText } from "@/lib/knowledge/search";
import { loadOrg } from "@/lib/org";
import { ADMINS, MANAGERS } from "@/lib/roles";
import { syncVoicePlatforms } from "@/lib/raya-sync";
import { isPlatformAdmin } from "@/lib/auth/platform";
import { curatedVoice, customerMessage, customerSyncLog } from "@/lib/white-label";
import type { ActionState, SyncState } from "../actions";
import { logOps } from "@/lib/ops";

const ok = (msg: string): ActionState => ({ ok: msg, at: Date.now() });
const fail = (msg: string): ActionState => ({ error: msg, at: Date.now() });
const str = (fd: FormData, k: string, max = 500) => String(fd.get(k) ?? "").trim().slice(0, max);
const idOf = (fd: FormData) => {
  const n = Number(str(fd, "id", 12));
  if (!Number.isSafeInteger(n) || n <= 0) throw new Error("Invalid id");
  return n;
};
const issues = (e: z.ZodError) => e.issues.map((i) => i.message).join(" · ");

const revalidateAgents = (id?: number) => {
  revalidatePath("/app/agents");
  if (id) revalidatePath(`/app/agents/${id}`);
  revalidatePath("/app/test-call");
  revalidatePath("/app/knowledge");
};

// --- Create ----------------------------------------------------------------------

/** New agent from an industry template, optionally with that industry's starter FAQ as its own knowledge. */
export async function createAgent(_p: ActionState, fd: FormData): Promise<ActionState> {
  const user = await requireUser(MANAGERS);
  const industry = z.enum(INDUSTRY_IDS).safeParse(str(fd, "industry"));
  if (!industry.success) return fail("Choose an industry.");
  if ((await user.db.agent.count()) >= MAX_AGENTS) return fail(`A workspace can have up to ${MAX_AGENTS} agents.`);
  const ent = await orgEntitlement(user.orgId);
  if (!ent.active) return fail(ent.message ?? "Choose a plan to add agents.");
  if (!withinLimit(ent.limits.agents, await user.db.agent.count({ where: { active: true } }))) return fail(`Your plan includes ${ent.limits.agents} agent(s). Upgrade in Billing to add more.`);
  const t = agentTemplate(industry.data, str(fd, "name", 80));
  const agent = await user.db.agent.create({ data: { ...t, isDefault: (await user.db.agent.count({ where: { active: true } })) === 0 } as never });
  if (fd.get("starterFaq") === "on") {
    const ind = industryOf(industry.data);
    await ingestText({ id: user.orgId, db: user.db }, { title: `${t.name} · starter FAQ`, category: "faq", text: ind.sampleFaq, userId: user.id, kind: "md", agentId: agent.id });
  }
  await audit(user.orgId, user.id, "agent.create", "Agent", agent.id, { industry: industry.data });
  revalidateAgents();
  redirect(`/app/agents/${agent.id}?created=1`);
}

// --- Edit ------------------------------------------------------------------------

const e164 = /^\+\d{8,15}$/;
const AgentInput = z.object({
  name: z.string().trim().min(1, "Give the agent a label, e.g. Real estate desk").max(80),
  agentName: z.string().trim().min(1, "The agent needs a name it introduces itself with").max(60),
  industry: z.enum(INDUSTRY_IDS),
  language: z.enum(["multi", "en", "hi"]),
  voiceProvider: z.enum(["vapi", "11labs", "cartesia", "sarvam", "azure"]),
  voiceId: z.string().trim().min(2, "Choose a voice").max(80).regex(/^[\w.-]+$/, "Voice id: letters, numbers, dots and dashes"),
  voiceModel: z.string().trim().max(40).regex(/^[\w.:-]*$/),
  voiceSpeed: z.coerce.number().min(0.75).max(1.5),
  llmProvider: z.enum(LLM_PROVIDER_IDS as [string, ...string[]]),
  llmModel: z.string().trim().min(2, "Choose an AI model").max(80),
  customRole: z.string().max(600),
  customGoals: z.string().max(2000),
  customBooking: z.string().trim().max(60),
  backgroundSound: z.enum(["office", "off"]),
  agentInstructions: z.string().max(4000),
  transferNumber: z.string().trim().max(20).refine((v) => !v || e164.test(v), "Hand-over number in +E.164 format, e.g. +919876543210"),
  twilioPhoneNumbers: z.string().trim().max(400).refine((v) => splitList(v).every((n) => e164.test(n)), "Twilio numbers in +E.164 format, comma separated"),
  vapiPhoneNumbers: z.string().trim().max(400).regex(/^[A-Za-z0-9,\s-]*$/, "Vapi phone number ids: letters, numbers, dashes, commas"),
  vapiAssistantId: z.string().trim().max(80).regex(/^[A-Za-z0-9-]*$/, "Assistant id: letters, numbers and dashes only"),
  dograhAgentUuid: z.string().trim().max(80).regex(/^[A-Za-z0-9-]*$/, "Dograh agent UUID: letters, numbers and dashes only"),
  rayaAgentId: z.string().trim().max(80).regex(/^[A-Za-z0-9-]*$/, "Raya agent ID: letters, numbers and dashes only"),
});

export async function saveAgentConfig(_p: ActionState, fd: FormData): Promise<ActionState> {
  const user = await requireUser(MANAGERS);
  const id = idOf(fd);
  const agent = await user.db.agent.findUnique({ where: { id } });
  if (!agent) return fail("Agent not found.");
  const raw: Record<string, string> = Object.fromEntries(Object.keys(AgentInput.shape).map((k) => [k, str(fd, k, 4000)]));
  const platform = await isPlatformAdmin(user);
  if (!platform) {
    // White-label: the AI model, voice engine, numbers and provider ids are assigned by the platform team.
    // A customer picks a voice from the curated list only; everything else keeps what is saved.
    Object.assign(raw, {
      llmProvider: agent.llmProvider, llmModel: agent.llmModel, voiceModel: agent.voiceModel ?? "",
      twilioPhoneNumbers: agent.twilioPhoneNumbers ?? "", vapiPhoneNumbers: agent.vapiPhoneNumbers ?? "",
          vapiAssistantId: agent.vapiAssistantId ?? "", dograhAgentUuid: agent.dograhAgentUuid ?? "", rayaAgentId: agent.rayaAgentId ?? "",
    });
    const chosen = str(fd, "voice", 120);
    const curated = curatedVoice(chosen);
    if (curated) {
      raw.voiceProvider = curated.provider;
      raw.voiceId = curated.voiceId;
      raw.voiceModel = "";
    } else if (!chosen) {
      // "Keep the custom voice our team set up".
      raw.voiceProvider = agent.voiceProvider;
      raw.voiceId = agent.voiceId;
      raw.voiceSpeed = String(agent.voiceSpeed);
    } else {
      return fail("Choose a voice from the list.");
    }
  }
  const parsed = AgentInput.safeParse(raw);
  if (!parsed.success) return fail(issues(parsed.error));
  const d = parsed.data;
  if (platform && (!isLlmProvider(d.llmProvider) || !validLlmModel(d.llmProvider, d.llmModel))) return fail("Choose an AI model from the list for that provider.");
  if (platform && d.voiceProvider === "sarvam") {
    if (!SARVAM_SPEAKERS.some((v) => v.id === d.voiceId)) return fail("Choose a Sarvam voice from the list.");
    if (!SARVAM_MODELS.some((m) => m.id === d.voiceModel)) d.voiceModel = SARVAM_MODELS[0].id;
  }
  // Speeds above 1.2× are only for Sarvam (its pace range is wider); other voices stay in 0.8–1.2.
  if (d.voiceProvider !== "sarvam") d.voiceSpeed = Math.min(1.2, Math.max(0.8, d.voiceSpeed));
  const transfers = readTransferForm((k) => str(fd, k, 300));
  if ("error" in transfers) return fail(transfers.error);
  const twilio = splitList(d.twilioPhoneNumbers);
  const vapiNums = splitList(d.vapiPhoneNumbers);
  // A phone number (or assistant) answers for one agent only, or inbound calls would be ambiguous.
  const others = await user.db.agent.findMany({ where: { id: { not: id } }, select: { name: true, twilioPhoneNumbers: true, vapiPhoneNumbers: true, vapiAssistantId: true } });
  for (const o of others) {
    const clash = twilio.find((n) => splitList(o.twilioPhoneNumbers).includes(n)) ?? vapiNums.find((n) => splitList(o.vapiPhoneNumbers).includes(n));
    if (clash) return fail(`${clash} already belongs to the agent "${o.name}". One number answers for one agent.`);
    if (d.vapiAssistantId && o.vapiAssistantId === d.vapiAssistantId) return fail(platform ? `That assistant id already belongs to "${o.name}".` : "This agent's settings clash with another agent. Please contact support.");
  }
  await user.db.agent.update({
    where: { id },
    data: {
      ...d,
      voiceModel: d.voiceModel || null,
      agentInstructions: d.agentInstructions || null,
      customRole: d.customRole.trim() || null,
      customGoals: d.customGoals.trim() || null,
      customBooking: d.customBooking || null,
      transferNumber: d.transferNumber || null,
      transferTargets: transfers.targets.length ? transfers.targets : Prisma.DbNull,
      twilioPhoneNumbers: twilio.join(",") || null,
      vapiPhoneNumbers: vapiNums.join(",") || null,
      vapiAssistantId: d.vapiAssistantId || null,
      dograhAgentUuid: d.dograhAgentUuid || null,
      rayaAgentId: d.rayaAgentId || null,
    },
  });
  // The default agent's industry is the workspace's main industry (sign-up choice, website texts).
  if (agent.isDefault && agent.industry !== d.industry) await prisma.organization.update({ where: { id: user.orgId }, data: { industry: d.industry } });
  await audit(user.orgId, user.id, "agent.update", "Agent", id, { industry: d.industry, language: d.language, transferTeams: transfers.targets.length, voice: `${d.voiceProvider}:${d.voiceId}`, model: `${d.llmProvider}:${d.llmModel}` });
  revalidateAgents(id);
  if (!platform) return ok(agent.vapiAssistantId ? "Saved. Press “Activate / update agent” to send the changes to the live agent." : "Saved. Press “Activate agent” to put this agent live.");
  return ok(agent.vapiAssistantId ? "Saved. Press “Connect / update Vapi” to send the changes to the live assistant." : "Saved. Press “Connect / update Vapi” to create this agent's assistant.");
}

// --- Default / active / delete / demo ----------------------------------------------

export async function setDefaultAgent(fd: FormData) {
  const user = await requireUser(MANAGERS);
  const id = idOf(fd);
  const agent = await user.db.agent.findUnique({ where: { id } });
  if (!agent?.active) return;
  await user.db.agent.updateMany({ where: { isDefault: true }, data: { isDefault: false } });
  await user.db.agent.update({ where: { id }, data: { isDefault: true } });
  await prisma.organization.update({ where: { id: user.orgId }, data: { industry: agent.industry } });
  await audit(user.orgId, user.id, "agent.default", "Agent", id);
  revalidateAgents(id);
}

export async function setAgentActive(fd: FormData) {
  const user = await requireUser(MANAGERS);
  const id = idOf(fd);
  const on = str(fd, "on") === "1";
  const agent = await user.db.agent.findUnique({ where: { id } });
  if (!agent) return;
  if (!on && agent.isDefault) return; // make another agent the default first
  await user.db.agent.update({ where: { id }, data: { active: on, ...(on ? {} : { isDemo: false }) } });
  await audit(user.orgId, user.id, on ? "agent.activate" : "agent.deactivate", "Agent", id);
  revalidateAgents(id);
}

/** Delete an agent. Its calls, contacts and documents stay (they move to the default agent / shared). */
export async function deleteAgent(fd: FormData) {
  const user = await requireUser(ADMINS);
  const id = idOf(fd);
  const agent = await user.db.agent.findUnique({ where: { id } });
  if (!agent || agent.isDefault) return;
  await user.db.agent.delete({ where: { id } });
  await audit(user.orgId, user.id, "agent.delete", "Agent", id, { name: agent.name });
  revalidateAgents();
  redirect("/app/agents");
}

/**
 * Show this agent in the public "Talk to the bot" demo on the website. Only the platform owner's workspace
 * (the one that runs the website) can do this: demo calls use its Vapi credit.
 */
export async function setAgentDemo(fd: FormData) {
  const user = await requireUser(ADMINS);
  const org = await loadOrg(user.orgId);
  if (!org?.usePlatformKeys) return;
  const id = idOf(fd);
  const on = str(fd, "on") === "1";
  const agent = await user.db.agent.findUnique({ where: { id } });
  if (!agent?.active) return;
  // One demo agent per industry.
  if (on) await user.db.agent.updateMany({ where: { isDemo: true, industry: agent.industry, id: { not: id } }, data: { isDemo: false } });
  await user.db.agent.update({ where: { id }, data: { isDemo: on } });
  await audit(user.orgId, user.id, on ? "agent.demo_on" : "agent.demo_off", "Agent", id);
  revalidateAgents(id);
  revalidatePath("/demo");
}

// --- Vapi --------------------------------------------------------------------------

/** "Connect / update Vapi" for one agent (the shared tools are updated too). */
export async function connectAgent(_p: SyncState, fd: FormData): Promise<SyncState> {
  const user = await requireUser(ADMINS);
  const id = idOf(fd);
  try {
    await requireEntitlement(user.orgId);
    const log = await syncVoicePlatforms((await loadOrg(user.orgId))!, id);
    await audit(user.orgId, user.id, "vapi.sync", "Agent", id);
    revalidateAgents(id);
    if (!(await isPlatformAdmin(user))) return { ok: "Activated.", log: customerSyncLog(log), at: Date.now() };
    return { ok: "Connected.", log, at: Date.now() };
  } catch (e) {
    const msg = e instanceof Error ? e.message : "Could not connect Vapi.";
    if (!(await isPlatformAdmin(user))) {
      console.warn("[agent activate]", user.orgId, id, msg);
      await logOps("sync", msg, { orgId: user.orgId });
      return { error: customerMessage(msg, "The agent could not be activated right now. Please try again in a minute or contact support."), at: Date.now() };
    }
    return { error: msg, at: Date.now() };
  }
}
