import "server-only";
import { DEMO_BRANDS, DEMO_INDUSTRIES, DEMO_PROFILES, type DemoIndustry } from "./demo-content";
import { industryOf } from "./industries";
import { ingestText, invalidateKnowledge, knowledgeDigest } from "./knowledge/search";
import type { Org } from "./org";
import { platformOrgId, loadOrg } from "./org";

/**
 * The website demo bots, saved permanently: one real agent per example brand (Nestvara Homes, Yatrava
 * Holidays …) in the PLATFORM OWNER's workspace, marked "website demo", each with its own knowledge document
 * in the database. After "Connect" they are permanent Vapi assistants, so the /demo voice call and the demo
 * chat keep working for as long as the platform runs. The owner trains them like any agent: edit the agent,
 * or upload more documents for that agent on the Knowledge page.
 *
 * Safe to repeat: existing agents and documents are kept (the owner's edits are never overwritten) unless
 * `reset` asks to restore the built-in FAQ.
 */

export const demoFaqTitle = (industry: DemoIndustry) => `${DEMO_PROFILES[industry].business} FAQ (website demo)`;

/** Male agents (Aarav, Kabir) get a male Indian voice; the others the default female one. */
const voiceFor = (industry: DemoIndustry) => (DEMO_PROFILES[industry].gender === "m" ? "Sagar" : "Naina");

export type DemoInstallResult = { created: number; trained: number; kept: number; agentIds: number[]; log: string[] };

export async function installDemoAgents(org: Org, opts: { userId?: number; reset?: boolean } = {}): Promise<DemoInstallResult> {
  if (!org.usePlatformKeys) throw new Error("Demo agents belong to the platform owner's workspace only.");
  const out: DemoInstallResult = { created: 0, trained: 0, kept: 0, agentIds: [], log: [] };

  for (const industry of DEMO_INDUSTRIES) {
    const p = DEMO_PROFILES[industry];
    const ind = industryOf(industry);
    let agent = await org.db.agent.findFirst({ where: { isDemo: true, industry }, orderBy: { id: "asc" }, select: { id: true, active: true } });
    if (!agent) {
      agent = await org.db.agent.create({
        data: {
          name: `${p.business} · website demo`.slice(0, 80),
          industry,
          agentName: ind.agentName,
          language: "multi",
          voiceProvider: "vapi",
          voiceId: voiceFor(industry),
          isDemo: true,
          active: true,
          backgroundSound: "off",
          agentInstructions: [
            `You speak for ${p.business} ("${DEMO_BRANDS[industry].tagline}"), an example business in the MultiVoice website demo.`,
            "Answer only from the knowledge documents of this agent. Keep replies short (one or two sentences): website demo calls last at most 3 minutes.",
          ].join("\n"),
        } as never,
        select: { id: true, active: true },
      });
      out.created++;
      out.log.push(`${p.business}: agent "${ind.agentName}" created.`);
    } else if (!agent.active) {
      await org.db.agent.update({ where: { id: agent.id }, data: { active: true } });
      out.log.push(`${p.business}: agent switched back on.`);
    }
    out.agentIds.push(agent.id);

    const title = demoFaqTitle(industry);
    if (opts.reset) await org.db.knowledgeDocument.deleteMany({ where: { agentId: agent.id, title } });
    const docs = await org.db.knowledgeDocument.count({ where: { agentId: agent.id, status: "ACTIVE" } });
    if (!docs || opts.reset) {
      await ingestText({ id: org.id, db: org.db }, { title, category: "faq", text: p.faq, kind: "md", userId: opts.userId, agentId: agent.id });
      out.trained++;
      out.log.push(`${p.business}: knowledge saved (${p.faq.length.toLocaleString("en-IN")} characters).`);
    } else {
      out.kept++;
      out.log.push(`${p.business}: already trained (${docs} document${docs === 1 ? "" : "s"}), kept as it is.`);
    }
  }
  invalidateKnowledge(org.id);
  return out;
}

/** Status for the admin console: which demo brands are saved, trained and connected to the voice service. */
export async function demoAgentStatus(org: Org) {
  const rows = await org.db.agent.findMany({
    where: { isDemo: true, industry: { in: DEMO_INDUSTRIES } },
    select: { id: true, industry: true, active: true, vapiAssistantId: true, _count: { select: { documents: true } } },
    orderBy: { id: "asc" },
  });
  return DEMO_INDUSTRIES.map((industry) => {
    const a = rows.find((r) => r.industry === industry);
    return {
      industry,
      business: DEMO_PROFILES[industry].business,
      logo: DEMO_BRANDS[industry].logo,
      agentId: a?.id ?? null,
      active: Boolean(a?.active),
      documents: a?._count.documents ?? 0,
      connected: Boolean(a?.vapiAssistantId),
    };
  });
}

// --- Demo chat: the trained knowledge from the database (cached briefly; falls back to the built-in FAQ) ---

const cache = new Map<DemoIndustry, { at: number; text: string | null }>();
const TTL = 5 * 60_000;

export async function demoKnowledge(industry: DemoIndustry): Promise<string | null> {
  const hit = cache.get(industry);
  if (hit && Date.now() - hit.at < TTL) return hit.text;
  let text: string | null = null;
  try {
    const id = await platformOrgId();
    const org = id ? await loadOrg(id) : null;
    const agent = org ? await org.db.agent.findFirst({ where: { isDemo: true, active: true, industry }, orderBy: { id: "asc" }, select: { id: true } }) : null;
    text = org && agent ? await knowledgeDigest({ id: org.id, db: org.db }, agent.id, 12_000, true) : null;
  } catch {
    text = null;
  }
  cache.set(industry, { at: Date.now(), text });
  return text;
}
