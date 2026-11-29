"use server";

import { z } from "zod";
import {
  LANGUAGES, LLM_MODELS, VAPI_VOICES, VOICE_PRESETS, buildModel, buildSystemPrompt, buildTranscriber, buildTurnTaking, buildVoice, firstMessage,
  type AgentSettings,
} from "@/lib/agent-config";
import { agentById, agentSettings } from "@/lib/agents";
import { audit } from "@/lib/audit";
import { requireUser } from "@/lib/auth/guard";
import { PlanRequiredError, requireEntitlement } from "@/lib/billing/entitlement";
import { questionnairePrompt } from "@/lib/intel/prompt";
import { questionnaireForAgent } from "@/lib/intel/questionnaire";
import { knowledgeDigest } from "@/lib/knowledge/search";
import { TEAM } from "@/lib/roles";
import { getSettings } from "@/lib/settings";

/**
 * Live browser tests WITHOUT saving anything: an inline (transient) Vapi assistant built on the server from
 * the agent's real configuration, or from a quick form. No server URL and no tools are attached, so these
 * calls never touch the CRM. Only the system prompt, voice and model settings go to the browser (no keys).
 */

export type InlineAssistant = Record<string, unknown>;
export type BuildResult = { assistant?: InlineAssistant; variables?: Record<string, string>; error?: string };

const TEST_NOTE = `[Test mode]
This is a live test in the browser. Tools are switched off: do not try to look anything up or book anything;
answer from the facts above, and when you would normally save, book or transfer, just say what you would do.`;

function inline(cfg: AgentSettings, industry: string, system: string, greeting: string): InlineAssistant {
  return {
    name: `Test · ${cfg.agentName}`.slice(0, 40),
    firstMessageMode: "assistant-speaks-first",
    firstMessage: greeting,
    // The agent's own AI provider + model. A Sarvam voice needs the webhook secret, which must not reach the
    // browser, so browser tests of a Sarvam agent use the default natural voice (buildVoice without context).
    model: buildModel(cfg, `${system}\n\n${TEST_NOTE}`),
    voice: buildVoice(cfg),
    transcriber: buildTranscriber(cfg),
    ...buildTurnTaking(),
    backgroundSound: "off",
    maxDurationSeconds: 600,
    metadata: { test: true, industry },
  };
}

async function guard() {
  const user = await requireUser(TEAM);
  try {
    await requireEntitlement(user.orgId);
  } catch (e) {
    return { user, error: e instanceof PlanRequiredError ? e.message : "Choose a plan to run test calls." };
  }
  return { user, error: null as string | null };
}

/** "With an agent" for an agent that is not connected to Vapi yet: its real prompt, voice and knowledge. */
export async function buildAgentDraftAssistant(agentId: number): Promise<BuildResult> {
  const { user, error } = await guard();
  if (error) return { error };
  if (!Number.isSafeInteger(agentId) || agentId <= 0) return { error: "Choose an agent." };
  const agent = await agentById({ db: user.db }, agentId);
  if (!agent) return { error: "Agent not found." };
  const s = await getSettings(user.orgId);
  const cfg = agentSettings(agent, s);
  const [knowledge, questionnaire] = await Promise.all([
    knowledgeDigest({ id: user.orgId, db: user.db }, agent.id).catch(() => null),
    questionnaireForAgent(user.db, agent.id),
  ]);
  const system = buildSystemPrompt(cfg, agent.industry, knowledge, questionnaire?.fields.length ? questionnairePrompt(questionnaire) : null);
  await audit(user.orgId, user.id, "test_call.draft", "Agent", agent.id);
  return {
    assistant: inline(cfg, agent.industry, system, firstMessage(cfg, agent.industry)),
    variables: { businessName: s.businessName, agentName: agent.agentName, customerName: user.name.split(" ")[0], company: "", city: "", notes: "Browser draft test by staff." },
  };
}

const VOICE_IDS = [...VAPI_VOICES.map((v) => `vapi:${v.id}`), ...VOICE_PRESETS.map((v) => `azure:${v.id}`)];

const QuickInput = z.object({
  agentName: z.string().trim().min(1, "Give the test agent a name.").max(60),
  greeting: z.string().trim().min(2, "Write the first sentence the agent says.").max(400),
  instructions: z.string().trim().min(10, "Write a few lines about what the agent should do.").max(4000),
  language: z.enum(LANGUAGES.map((l) => l.id) as [string, ...string[]]),
  voice: z.enum(VOICE_IDS as [string, ...string[]]),
  llmModel: z.enum(LLM_MODELS),
  knowledge: z.string().max(12_000).optional().default(""),
});
export type QuickInputValue = z.input<typeof QuickInput>;

/** "Without an agent": a quick, throw-away assistant from a form. Nothing is saved. */
export async function buildQuickAssistant(input: QuickInputValue): Promise<BuildResult> {
  const { user, error } = await guard();
  if (error) return { error };
  const parsed = QuickInput.safeParse(input);
  if (!parsed.success) return { error: parsed.error.issues.map((i) => i.message).join(" · ") };
  const d = parsed.data;
  const s = await getSettings(user.orgId);
  const [provider, voiceId] = d.voice.split(":") as [string, string];
  const cfg: AgentSettings = {
    businessName: s.businessName,
    agentName: d.agentName,
    agentInstructions: d.instructions,
    language: d.language,
    voiceProvider: provider,
    voiceId,
    voiceModel: null,
    voiceSpeed: 1,
    llmModel: d.llmModel,
    timezone: s.timezone,
    followUpHours: s.followUpHours,
    transferNumber: null,
    backgroundSound: "off",
  };
  const system = buildSystemPrompt(cfg, "general", d.knowledge.trim() || null, null);
  await audit(user.orgId, user.id, "test_call.quick");
  return {
    assistant: inline(cfg, "general", system, d.greeting),
    variables: { businessName: s.businessName, agentName: d.agentName, customerName: user.name.split(" ")[0], company: "", city: "", notes: "Quick browser test by staff." },
  };
}
