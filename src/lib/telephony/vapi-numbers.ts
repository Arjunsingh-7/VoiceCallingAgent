import "server-only";
import { decrypt, encrypt } from "../crypto";
import { ensureWebhookSecret, orgKeys, type Org } from "../org";
import { getSettings } from "../settings";
import { siteUrl } from "../site";
import { VapiError, vapiApi } from "../vapi";
import {
  NumberSetupError, PROVIDER_NAME, addNumberSchema, credentialBody, displayNumber, phoneNumberBody, secretConfig, shortError, withId,
  type AddNumberInput, type CarrierKeys,
} from "./numbers-core";

/**
 * Phone numbers on any carrier, connected through the workspace's own Vapi account. Each number gets a
 * PhoneNumber row (status pending → active | error). Carrier secrets are encrypted in `configEnc` so a failed
 * setup can be retried; they are never shown again. The Vapi phone-number id is also added to the agent's
 * `vapiPhoneNumbers`, which the dialer uses for outbound calls from that agent.
 */

export { NumberSetupError };

type VapiPhone = { id: string; number?: string; status?: string };
type VapiCredential = { id: string };

/** The org's Vonage / Telnyx keys from Settings (saved on the Connections page). */
export function carrierKeys(s: Awaited<ReturnType<typeof getSettings>>): CarrierKeys {
  const r = s as unknown as { vonageApiKey?: string | null; vonageApiSecretEnc?: string | null; telnyxKeyEnc?: string | null };
  return { vonageApiKey: r.vonageApiKey?.trim() || null, vonageApiSecret: decrypt(r.vonageApiSecretEnc), telnyxApiKey: decrypt(r.telnyxKeyEnc) };
}

async function vapiKey(org: Org) {
  const s = await getSettings(org.id);
  const key = (await orgKeys(org, s)).vapiApiKey;
  if (!key) throw new NumberSetupError("Connect Vapi first: save your Vapi private key on the Connections page (Settings → Integrations).");
  return { key, s };
}

async function serverFor(org: Org) {
  const secret = await ensureWebhookSecret(org.id);
  return { url: `${siteUrl()}/api/hooks/${org.publicKey}/vapi`, timeoutSeconds: 20, headers: { Authorization: `Bearer ${secret}` } };
}

async function connectedAgent(org: Org, agentId: number) {
  const agent = await org.db.agent.findUnique({ where: { id: agentId }, select: { id: true, name: true, vapiAssistantId: true, vapiPhoneNumbers: true } });
  if (!agent) throw new NumberSetupError("Choose an agent for this number.");
  if (!agent.vapiAssistantId) throw new NumberSetupError(`"${agent.name}" is not connected to Vapi yet. Open the agent and press Connect / update Vapi first.`);
  return agent;
}

async function setAgentNumber(org: Org, agentId: number, vapiId: string, add: boolean) {
  const a = await org.db.agent.findUnique({ where: { id: agentId }, select: { vapiPhoneNumbers: true } });
  if (!a) return;
  await org.db.agent.update({ where: { id: agentId }, data: { vapiPhoneNumbers: withId(a.vapiPhoneNumbers, vapiId, add) } });
}

const ignore404 = (e: unknown) => {
  if (e instanceof VapiError && e.status === 404) return;
  throw e;
};

/** Create the row, then provision at Vapi. Returns the row (status active or error). */
export async function addPhoneNumber(org: Org, input: AddNumberInput, agentId: number) {
  const agent = await connectedAgent(org, agentId);
  await vapiKey(org); // fail early, before a row is written
  const row = await org.db.phoneNumber.create({
    data: {
      provider: input.provider,
      number: displayNumber(input),
      label: input.label ?? null,
      carrier: input.provider === "sip" ? input.carrier : null,
      agentId: agent.id,
      configEnc: encrypt(JSON.stringify(secretConfig(input))),
      status: "pending",
    } as never,
  });
  return provision(org, row.id);
}

/** (Re)run the Vapi setup for a pending / failed row. */
export async function provision(org: Org, id: string) {
  const row = await org.db.phoneNumber.findUnique({ where: { id } });
  if (!row) throw new NumberSetupError("Number not found.");
  if (row.status === "active" && row.vapiPhoneNumberId) return row;
  const parsed = addNumberSchema.safeParse(JSON.parse(decrypt(row.configEnc) ?? "null"));
  if (!parsed.success) throw new NumberSetupError("The saved setup for this number is unreadable. Remove it and add it again.");
  const input = parsed.data;
  try {
    if (!row.agentId) throw new NumberSetupError("Choose an agent for this number.");
    const agent = await connectedAgent(org, row.agentId);
    const { key, s } = await vapiKey(org);
    const name = `${input.label ?? agent.name} ${PROVIDER_NAME[input.provider]}`.slice(0, 40);
    let credentialId = row.vapiCredentialId;
    const cred = credentialBody(input, carrierKeys(s), name);
    if (cred && !credentialId) {
      credentialId = (await vapiApi<VapiCredential>(key, "POST", "/credential", cred)).id;
      await org.db.phoneNumber.update({ where: { id }, data: { vapiCredentialId: credentialId } });
    }
    const pn = await vapiApi<VapiPhone>(key, "POST", "/phone-number", phoneNumberBody(input, { credentialId, assistantId: agent.vapiAssistantId!, server: await serverFor(org), name }));
    if (!pn?.id) throw new NumberSetupError("Vapi did not return a phone number id.");
    // Free Vapi numbers are inbound-only: they answer with the assistant but never place outbound calls.
    if (input.provider !== "vapi") await setAgentNumber(org, agent.id, pn.id, true);
    return org.db.phoneNumber.update({
      where: { id },
      data: { vapiPhoneNumberId: pn.id, number: pn.number ?? row.number, status: "active", lastError: null },
    });
  } catch (e) {
    await org.db.phoneNumber.update({ where: { id }, data: { status: "error", lastError: shortError(e) } });
    throw e instanceof NumberSetupError ? e : new NumberSetupError(shortError(e));
  }
}

/** Point a number at another agent (Vapi assistantId) and move its id between the agents' lists. */
export async function assignPhoneNumber(org: Org, id: string, agentId: number) {
  const row = await org.db.phoneNumber.findUnique({ where: { id } });
  if (!row) throw new NumberSetupError("Number not found.");
  const agent = await connectedAgent(org, agentId);
  if (row.vapiPhoneNumberId) {
    const { key } = await vapiKey(org);
    // Routing stays with this app (assistant-request), which reads the agent from these records.
    await vapiApi(key, "PATCH", `/phone-number/${encodeURIComponent(row.vapiPhoneNumberId)}`, { assistantId: null, server: await serverFor(org) });
    if (row.agentId && row.agentId !== agent.id) await setAgentNumber(org, row.agentId, row.vapiPhoneNumberId, false);
    if (row.provider !== "vapi") await setAgentNumber(org, agent.id, row.vapiPhoneNumberId, true);
  }
  return org.db.phoneNumber.update({ where: { id }, data: { agentId: agent.id } });
}

/** Delete at Vapi (number, then the credential we created), then here. A number already gone at Vapi is fine. */
export async function removePhoneNumber(org: Org, id: string) {
  const row = await org.db.phoneNumber.findUnique({ where: { id } });
  if (!row) return;
  if (row.vapiPhoneNumberId || row.vapiCredentialId) {
    const { key } = await vapiKey(org);
    if (row.vapiPhoneNumberId) await vapiApi(key, "DELETE", `/phone-number/${encodeURIComponent(row.vapiPhoneNumberId)}`).catch(ignore404);
    if (row.vapiCredentialId) await vapiApi(key, "DELETE", `/credential/${encodeURIComponent(row.vapiCredentialId)}`).catch(ignore404);
  }
  if (row.vapiPhoneNumberId) {
    const agents = await org.db.agent.findMany({ where: { vapiPhoneNumbers: { contains: row.vapiPhoneNumberId } }, select: { id: true } });
    for (const a of agents) await setAgentNumber(org, a.id, row.vapiPhoneNumberId, false);
  }
  await org.db.phoneNumber.delete({ where: { id } });
}

/** Vapi phone-number ids of an agent's active numbers (the dialer adds these to the agent's own list). */
export async function activeNumberIds(org: Pick<Org, "db">, agentId: number): Promise<string[]> {
  const rows = await org.db.phoneNumber.findMany({ where: { agentId, status: "active", vapiPhoneNumberId: { not: null }, provider: { not: "vapi" } }, select: { vapiPhoneNumberId: true } });
  return rows.map((r) => r.vapiPhoneNumberId!).filter(Boolean);
}

/** Rows for the Numbers page (no secrets). */
export async function listPhoneNumbers(org: Pick<Org, "db">) {
  return org.db.phoneNumber.findMany({
    orderBy: { createdAt: "asc" },
    select: { id: true, provider: true, number: true, label: true, carrier: true, agentId: true, vapiPhoneNumberId: true, status: true, lastError: true, createdAt: true },
  });
}
