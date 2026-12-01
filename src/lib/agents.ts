import "server-only";
import { parseTransferTargets } from "./transfer-targets";
import type { Agent } from "@prisma/client";
import type { AgentSettings } from "./agent-config";
import { INDUSTRY_IDS, industryOf, type IndustryId } from "./industries";
import type { Org } from "./org";
import type { AppSettings } from "./settings";
import { DEMO_PROFILES, type DemoIndustry } from "./demo-content";

/** The example brand a website demo agent speaks for (e.g. "Nestvara Homes"), or null for normal agents. */
export function demoBusinessName(agent: Pick<Agent, "isDemo" | "industry">): string | null {
  if (!agent.isDemo) return null;
  return DEMO_PROFILES[agent.industry as DemoIndustry]?.business ?? null;
}

/**
 * Several voice agents per organization (for example a real-estate desk and a travel desk). Each agent has
 * its own industry template, voice, language, instructions, Vapi assistant, phone numbers and (optionally)
 * its own knowledge documents. One agent is the default: it takes calls nothing else claims and places
 * outbound calls for contacts without an agent of their own.
 */

export type { Agent };

export const MAX_AGENTS = 20;

export const splitList = (v: string | null | undefined) => (v ?? "").split(/[\s,]+/).map((x) => x.trim()).filter(Boolean);

export async function listAgents(org: Pick<Org, "db">, opts: { includeInactive?: boolean } = {}) {
  return org.db.agent.findMany({
    where: opts.includeInactive ? {} : { active: true },
    orderBy: [{ isDefault: "desc" }, { id: "asc" }],
  });
}

/** The organization's default agent; one is created from the organization's industry if none exists. */
export async function defaultAgent(org: Pick<Org, "db" | "industry">): Promise<Agent> {
  const found =
    (await org.db.agent.findFirst({ where: { isDefault: true, active: true }, orderBy: { id: "asc" } })) ??
    (await org.db.agent.findFirst({ where: { active: true }, orderBy: { id: "asc" } }));
  if (found) {
    if (!found.isDefault) await org.db.agent.update({ where: { id: found.id }, data: { isDefault: true } });
    return { ...found, isDefault: true };
  }
  const ind = industryOf(org.industry);
  return org.db.agent.create({ data: { name: "Main agent", industry: ind.id, agentName: ind.agentName, isDefault: true } as never });
}

/** An agent of this organization (inactive ones too: old calls still show their agent). */
export async function agentById(org: Pick<Org, "db">, id: number | null | undefined) {
  if (!id || !Number.isSafeInteger(id)) return null;
  return org.db.agent.findUnique({ where: { id } });
}

/** Which agent a provider call belongs to: the assistant on the call, then the business number, then the default. */
export async function resolveAgent(
  org: Pick<Org, "db" | "industry">,
  hint: { agentId?: number | null; assistantId?: string | null; phoneNumberId?: string | null; businessNumber?: string | null; dograhAgentUuid?: string | null; rayaAgentId?: string | null },
): Promise<Agent> {
  if (hint.agentId) {
    const a = await agentById(org, hint.agentId);
    if (a) return a;
  }
  const agents = await listAgents(org);
  const pick =
    (hint.assistantId && agents.find((a) => a.vapiAssistantId === hint.assistantId)) ||
    (hint.dograhAgentUuid && agents.find((a) => a.dograhAgentUuid === hint.dograhAgentUuid)) ||
    (hint.rayaAgentId && agents.find((a) => a.rayaAgentId === hint.rayaAgentId)) ||
    (hint.phoneNumberId && agents.find((a) => splitList(a.vapiPhoneNumbers).includes(hint.phoneNumberId!))) ||
    (hint.businessNumber && agents.find((a) => splitList(a.twilioPhoneNumbers).includes(hint.businessNumber!)));
  if (pick) return pick;
  // Numbers added on the Numbers page remember their agent.
  if (hint.phoneNumberId) {
    const row = await org.db.phoneNumber.findFirst({ where: { vapiPhoneNumberId: hint.phoneNumberId }, select: { agentId: true } });
    const a = row?.agentId ? agents.find((x) => x.id === row.agentId) : null;
    if (a) return a;
  }
  return defaultAgent(org);
}

/** What the prompt / voice builders need: the agent plus the organization's business details. */
export function agentSettings(agent: Agent, s: Pick<AppSettings, "businessName" | "timezone" | "followUpHours">): AgentSettings {
  return {
    // A website demo agent speaks for its example brand, not for the platform owner's business.
    businessName: demoBusinessName(agent) ?? s.businessName,
    agentName: agent.agentName,
    agentInstructions: agent.agentInstructions,
    language: agent.language,
    voiceProvider: agent.voiceProvider,
    voiceId: agent.voiceId,
    voiceModel: agent.voiceModel,
    voiceSpeed: agent.voiceSpeed,
    llmModel: agent.llmModel,
    llmProvider: agent.llmProvider,
    customRole: agent.customRole,
    customGoals: agent.customGoals,
    customBooking: agent.customBooking,
    timezone: s.timezone,
    followUpHours: s.followUpHours,
    transferNumber: agent.transferNumber,
    transferTargets: parseTransferTargets(agent.transferTargets),
    backgroundSound: agent.backgroundSound,
  };
}

/** Sensible starting values for a new agent of an industry. */
export function agentTemplate(industry: string, name?: string) {
  const ind = industryOf(industry);
  return {
    name: (name?.trim() || `${ind.name} desk`).slice(0, 80),
    industry: ind.id as IndustryId,
    agentName: ind.agentName,
  };
}

export const isIndustry = (v: unknown): v is IndustryId => typeof v === "string" && (INDUSTRY_IDS as readonly string[]).includes(v);
