import "server-only";
import { prisma } from "./db";
import { DEMO_INDUSTRIES, type DemoIndustry } from "./demo-content";
import { orgKeys } from "./org";
import { getSettings } from "./settings";

export type DemoVoice = { publicKey: string | null; agents: Partial<Record<DemoIndustry, { assistantId: string; agentName: string }>> };

/**
 * The live AI voice call on /demo: the platform owner's agents marked "Use in website demo" (one per
 * industry) and its Vapi PUBLIC key. Nothing secret leaves the server: a Vapi public key is meant for
 * browsers (restrict it to this website's domain and these assistants in the Vapi dashboard).
 * No demo agents / no key → the page offers the instant browser demo only.
 */
export async function demoVoice(): Promise<DemoVoice> {
  try {
    const org = await prisma.organization.findFirst({ where: { usePlatformKeys: true, active: true }, orderBy: { id: "asc" }, select: { id: true, usePlatformKeys: true } });
    if (!org) return { publicKey: null, agents: {} };
    const s = await getSettings(org.id);
    const publicKey = orgKeys(org, s).vapiPublicKey;
    if (!publicKey) return { publicKey: null, agents: {} };
    const rows = await prisma.agent.findMany({
      where: { organizationId: org.id, isDemo: true, active: true, vapiAssistantId: { not: null }, industry: { in: DEMO_INDUSTRIES } },
      select: { industry: true, vapiAssistantId: true, agentName: true },
    });
    const agents: DemoVoice["agents"] = {};
    for (const r of rows) agents[r.industry as DemoIndustry] = { assistantId: r.vapiAssistantId!, agentName: r.agentName };
    return { publicKey, agents };
  } catch (e) {
    console.error("[demo voice]", e instanceof Error ? e.message : e);
    return { publicKey: null, agents: {} };
  }
}
