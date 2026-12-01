import "server-only";
import { buildSystemPrompt } from "./agent-config";
import { agentSettings, listAgents } from "./agents";
import { questionnairePrompt } from "./intel/prompt";
import { loadQuestionnaire } from "./intel/questionnaire";
import { knowledgeDigest } from "./knowledge/search";
import { ensureWebhookSecret, orgKeys, type Org } from "./org";
import { buildRayaTools, mergeRayaTools } from "./raya-tools";
import { getSettings } from "./settings";
import { siteUrl } from "./site";
import { syncVapi } from "./vapi-sync";

/**
 * Syncs active agents to Raya (v1.getraya.app/api/agent): pushes persona, industry guidance, knowledge
 * digest, and MultiVoice HTTP booking/knowledge tools (`tools.llm_tools`).
 */

async function rayaFetch<T = Record<string, unknown>>(base: string, apiKey: string, method: string, path: string, body?: unknown): Promise<T> {
  const res = await fetch(`${base}${path}`, {
    method,
    headers: { "X-API-Key": apiKey, "Content-Type": "application/json" },
    body: body === undefined ? undefined : JSON.stringify(body),
    signal: AbortSignal.timeout(15_000),
    cache: "no-store",
  });
  const text = await res.text();
  let json: Record<string, unknown> = {};
  try {
    json = text ? JSON.parse(text) : {};
  } catch {
    /* non-JSON */
  }
  if (!res.ok) {
    const msg = typeof json.message === "string" ? json.message : typeof json.error === "string" ? json.error : text.slice(0, 200);
    throw new Error(`Raya ${method} ${path} → ${res.status}: ${msg}`);
  }
  return json as T;
}

export async function syncRaya(org: Org, onlyAgentId?: number): Promise<string[]> {
  const log: string[] = [];
  const s = await getSettings(org.id);
  const keys = await orgKeys(org, s);
  if (!keys.rayaApiKey) return log;

  const site = siteUrl();
  if (!/^https:\/\//.test(site) || /localhost|127\.0\.0\.1/.test(site)) {
    throw new Error("APP_URL must be the public https address of this app so Raya tools can reach it.");
  }
  const base = s.rayaBaseUrl.replace(/\/$/, "");
  const agents = (await listAgents(org)).filter((a) => !onlyAgentId || a.id === onlyAgentId);
  if (!agents.length) return log;

  const secret = await ensureWebhookSecret(org.id);
  const tools = buildRayaTools(`${site}/api/hooks/${org.publicKey}/raya/tools`, secret);

  for (const agent of agents) {
    const cfg = agentSettings(agent, s);
    const [knowledge, questionnaire] = await Promise.all([
      knowledgeDigest(org, agent.id, 12_000, agent.isDemo).catch(() => null),
      agent.questionnaireId ? loadQuestionnaire(org.db, agent.questionnaireId).catch(() => null) : Promise.resolve(null),
    ]);
    const instructions = buildSystemPrompt(cfg, agent.industry, knowledge, questionnaire ? questionnairePrompt(questionnaire) : null);

    if (agent.rayaAgentId) {
      // Raya docs: GET the agent first so existing custom tools are preserved before PATCHing.
      const current = await rayaFetch<{ tools?: { llm_tools?: unknown[] }; data?: { tools?: { llm_tools?: unknown[] } } }>(
        base, keys.rayaApiKey, "GET", `/agent/${encodeURIComponent(agent.rayaAgentId)}`,
      ).catch(() => null);
      const prevTools = current?.tools?.llm_tools ?? current?.data?.tools?.llm_tools;
      await rayaFetch(base, keys.rayaApiKey, "PATCH", `/agent/${encodeURIComponent(agent.rayaAgentId)}`, {
        name: `${agent.name} · ${cfg.agentName}`.slice(0, 80),
        instructions,
        tools: { llm_tools: mergeRayaTools(prevTools, tools) },
      });
      log.push(`Raya agent "${agent.name}" updated (${agent.rayaAgentId}) with ${tools.length} MultiVoice tools.`);
    } else {
      const created = await rayaFetch<{ id?: string; agent_id?: string; data?: { id?: string; agent_id?: string } }>(
        base, keys.rayaApiKey, "POST", "/agent", {
          name: `${agent.name} · ${cfg.agentName}`.slice(0, 80),
          instructions,
          tools: { llm_tools: tools },
        },
      );
      const id = created.id ?? created.agent_id ?? created.data?.id ?? created.data?.agent_id;
      if (id) {
        await org.db.agent.update({ where: { id: agent.id }, data: { rayaAgentId: String(id) } });
        log.push(`Raya agent "${agent.name}" created (${id}) with ${tools.length} MultiVoice tools.`);
      } else {
        log.push(`Raya agent "${agent.name}" created, but no id was returned.`);
      }
    }
  }
  return log;
}

/** Syncs agents to every configured voice platform (Vapi and/or Raya). */
export async function syncVoicePlatforms(org: Org, onlyAgentId?: number): Promise<string[]> {
  const s = await getSettings(org.id);
  const keys = await orgKeys(org, s);
  if (!keys.vapiApiKey && !keys.rayaApiKey) {
    throw new Error(org.usePlatformKeys ? "Save your Vapi or Raya API key first." : "The voice service is not set up yet. Please contact support.");
  }
  const log: string[] = [];
  if (keys.vapiApiKey) log.push(...(await syncVapi(org, onlyAgentId)));
  if (keys.rayaApiKey) log.push(...(await syncRaya(org, onlyAgentId)));
  return log;
}
