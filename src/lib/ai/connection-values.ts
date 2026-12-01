import "server-only";
import type { OrgKeys } from "../org";

/**
 * A workspace's effective credentials keyed by the Connections form field names (its own saved key, or the
 * platform's for the platform workspace). Server only: used for "Test" and for the page's status badges.
 */
export function connectionValues(k: OrgKeys): Record<string, string | null> {
  return {
    vapiApiKey: k.vapiApiKey, vapiPublicKey: k.vapiPublicKey, dograhApiKey: k.dograhApiKey, rayaApiKey: k.rayaApiKey,
    twilioAccountSid: k.twilioAccountSid, twilioAuthToken: k.twilioAuthToken,
    vonageApiKey: k.vonageApiKey, vonageApiSecret: k.vonageApiSecret, telnyxKey: k.telnyxKey,
    openaiKey: k.openaiKey, anthropicKey: k.anthropicKey, googleKey: k.geminiKey, groqKey: k.groqKey,
    openrouterKey: k.openrouterKey, "deep-seekKey": k.deepseekKey,
    elevenlabsKey: k.elevenlabsKey, cartesiaKey: k.cartesiaKey, deepgramKey: k.deepgramKey, sarvamKey: k.sarvamKey,
  };
}
