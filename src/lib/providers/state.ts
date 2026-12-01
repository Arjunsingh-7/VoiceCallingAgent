import "server-only";
import { defaultAgent, type Agent } from "../agents";
import { orgKeys, type Org } from "../org";
import { getSettings } from "../settings";
import { PROVIDERS, REST_MINUTES, parseOrder, usableProviders, type FailureKind, type ProviderHealth, type ProviderId } from "./failover";

/** Is each provider set up for this agent (default: the default agent) — keys saved + ids filled in? */
export async function providerSetup(org: Org, agent?: Agent): Promise<Record<ProviderId, { configured: boolean; missing: string[] }>> {
  const s = await getSettings(org.id);
  const k = (await orgKeys(org, s));
  const a = agent ?? (await defaultAgent(org));
  const vapiMissing = [...(k.vapiApiKey ? [] : ["Vapi API key"]), ...(a.vapiAssistantId ? [] : ["assistant (Connect Vapi)"]), ...(a.vapiPhoneNumbers ? [] : ["phone number"])];
  const dograhMissing = [...(k.dograhApiKey ? [] : ["Dograh API key"]), ...(a.dograhAgentUuid ? [] : ["Dograh agent UUID"])];
  const rayaMissing = [...(k.rayaApiKey ? [] : ["Raya API key"]), ...(a.rayaAgentId ? [] : ["Raya agent ID"])];
  return {
    vapi: { configured: vapiMissing.length === 0, missing: vapiMissing },
    dograh: { configured: dograhMissing.length === 0, missing: dograhMissing },
    raya: { configured: rayaMissing.length === 0, missing: rayaMissing },
  };
}

export async function providerStates(org: Org) {
  const rows = await org.db.providerState.findMany();
  return Object.fromEntries(PROVIDERS.map((p) => [p, rows.find((r) => r.provider === p) ?? null])) as Record<ProviderId, (typeof rows)[number] | null>;
}

export async function providerHealth(org: Org, agent?: Agent): Promise<Record<ProviderId, ProviderHealth>> {
  const [setup, states] = await Promise.all([providerSetup(org, agent), providerStates(org)]);
  return Object.fromEntries(PROVIDERS.map((p) => [p, { configured: setup[p].configured, restingUntil: states[p]?.cooldownUntil ?? null }])) as Record<ProviderId, ProviderHealth>;
}

/** Providers to use right now for this agent (default: the default agent), in the order from Settings. */
export async function activeProviders(org: Org, now = new Date(), agent?: Agent) {
  const s = await getSettings(org.id);
  return usableProviders(parseOrder(s.providerOrder), await providerHealth(org, agent), now);
}

const key = (org: Org, provider: ProviderId) => ({ organizationId_provider: { organizationId: org.id, provider } });

export async function recordFailure(org: Org, provider: ProviderId, kind: FailureKind, message: string) {
  const rest = REST_MINUTES[kind];
  const data = { lastError: message.slice(0, 300), lastErrorKind: kind, lastErrorAt: new Date(), ...(rest ? { cooldownUntil: new Date(Date.now() + rest * 60_000) } : {}) };
  await org.db.providerState.upsert({ where: key(org, provider), update: { ...data, failures: { increment: 1 } }, create: { provider, ...data, failures: 1 } as never });
  if (rest) await org.db.auditLog.create({ data: { action: "provider.rest", entity: "Provider", entityId: provider, detail: { kind, minutes: rest, message: message.slice(0, 200) } } as never });
}

export async function recordSuccess(org: Org, provider: ProviderId) {
  await org.db.providerState.upsert({ where: key(org, provider), update: { lastOkAt: new Date(), cooldownUntil: null, failures: 0 }, create: { provider, lastOkAt: new Date() } as never });
}

/** Manager pressed "Use again" in Settings. */
export async function clearRest(org: Org, provider: ProviderId) {
  await org.db.providerState.upsert({ where: key(org, provider), update: { cooldownUntil: null }, create: { provider } as never });
}
