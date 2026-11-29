import "server-only";
import { prisma } from "./db";
import { decrypt, encrypt, randomToken } from "./crypto";
import { getSettings, type AppSettings } from "./settings";
import { forOrg, type TenantDb } from "./tenant";

/** One organization as the call-handling code sees it: its id, scoped client and provider credentials. */
export type Org = { id: number; db: TenantDb; industry: string; usePlatformKeys: boolean; publicKey: string; name: string };

export async function loadOrg(id: number): Promise<Org | null> {
  const o = await prisma.organization.findUnique({ where: { id }, select: { id: true, industry: true, usePlatformKeys: true, publicKey: true, active: true, name: true } });
  if (!o?.active) return null;
  return { id: o.id, db: forOrg(o.id), industry: o.industry, usePlatformKeys: o.usePlatformKeys, publicKey: o.publicKey, name: o.name };
}

/** Webhook URLs carry the organization's public key: /api/hooks/<publicKey>/vapi … */
export async function orgByPublicKey(publicKey: string): Promise<Org | null> {
  if (!/^[A-Za-z0-9_-]{16,40}$/.test(publicKey)) return null;
  const o = await prisma.organization.findUnique({ where: { publicKey }, select: { id: true } });
  return o ? loadOrg(o.id) : null;
}

export type OrgKeys = {
  vapiApiKey: string | null;
  vapiPublicKey: string | null;
  dograhApiKey: string | null;
  twilioAccountSid: string | null;
  twilioAuthToken: string | null;
  webhookSecret: string | null;
  /** Bring-your-own provider keys (Connections page). */
  openaiKey: string | null;
  anthropicKey: string | null;
  geminiKey: string | null;
  groqKey: string | null;
  openrouterKey: string | null;
  deepseekKey: string | null;
  elevenlabsKey: string | null;
  deepgramKey: string | null;
  cartesiaKey: string | null;
  sarvamKey: string | null;
  vonageApiKey: string | null;
  vonageApiSecret: string | null;
  telnyxKey: string | null;
};

const env = (k: string) => process.env[k]?.trim() || null;

/**
 * The organization's own keys (encrypted in Settings). Only the platform owner's organization
 * (usePlatformKeys) may fall back to the keys in the server environment — a new sign-up never spends
 * the platform's provider credit.
 */
export function orgKeys(org: Pick<Org, "usePlatformKeys">, s: AppSettings): OrgKeys {
  const p = org.usePlatformKeys;
  return {
    vapiApiKey: decrypt(s.vapiApiKeyEnc) ?? (p ? env("VAPI_API_KEY") : null),
    vapiPublicKey: s.vapiPublicKey || (p ? env("NEXT_PUBLIC_VAPI_PUBLIC_KEY") : null),
    dograhApiKey: decrypt(s.dograhApiKeyEnc) ?? (p ? env("DOGRAH_API_KEY") : null),
    twilioAccountSid: s.twilioAccountSid || (p ? env("TWILIO_ACCOUNT_SID") : null),
    twilioAuthToken: decrypt(s.twilioAuthTokenEnc) ?? (p ? env("TWILIO_AUTH_TOKEN") : null),
    webhookSecret: decrypt(s.webhookSecretEnc),
    openaiKey: decrypt(s.openaiKeyEnc) ?? (p ? env("OPENAI_API_KEY") : null),
    anthropicKey: decrypt(s.anthropicKeyEnc) ?? (p ? env("ANTHROPIC_API_KEY") : null),
    geminiKey: decrypt(s.geminiKeyEnc) ?? (p ? env("GEMINI_API_KEY") : null),
    groqKey: decrypt(s.groqKeyEnc) ?? (p ? env("GROQ_API_KEY") : null),
    openrouterKey: decrypt(s.openrouterKeyEnc) ?? (p ? env("OPENROUTER_API_KEY") : null),
    deepseekKey: decrypt(s.deepseekKeyEnc) ?? (p ? env("DEEPSEEK_API_KEY") : null),
    elevenlabsKey: decrypt(s.elevenlabsKeyEnc) ?? (p ? env("ELEVENLABS_API_KEY") : null),
    deepgramKey: decrypt(s.deepgramKeyEnc) ?? (p ? env("DEEPGRAM_API_KEY") : null),
    cartesiaKey: decrypt(s.cartesiaKeyEnc) ?? (p ? env("CARTESIA_API_KEY") : null),
    sarvamKey: decrypt(s.sarvamKeyEnc) ?? (p ? env("SARVAM_API_KEY") : null),
    vonageApiKey: s.vonageApiKey || (p ? env("VONAGE_API_KEY") : null),
    vonageApiSecret: decrypt(s.vonageApiSecretEnc) ?? (p ? env("VONAGE_API_SECRET") : null),
    telnyxKey: decrypt(s.telnyxKeyEnc) ?? (p ? env("TELNYX_API_KEY") : null),
  };
}

/** The organization's webhook secret, created on first use. */
export async function ensureWebhookSecret(orgId: number): Promise<string> {
  const s = await getSettings(orgId);
  const existing = decrypt(s.webhookSecretEnc);
  if (existing) return existing;
  const secret = randomToken(32);
  await prisma.settings.update({ where: { organizationId: orgId }, data: { webhookSecretEnc: encrypt(secret) } });
  return secret;
}

/** The workspace's key for an AI provider (Connections page), or null. */
export function llmKey(keys: OrgKeys, provider: string): string | null {
  switch (provider) {
    case "openai": return keys.openaiKey;
    case "anthropic": return keys.anthropicKey;
    case "google": return keys.geminiKey;
    case "groq": return keys.groqKey;
    case "openrouter": return keys.openrouterKey;
    case "deep-seek": return keys.deepseekKey;
    default: return null;
  }
}

export const newPublicKey = () => randomToken(18); // 24 URL-safe characters
