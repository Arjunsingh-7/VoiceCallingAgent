"use server";

import { revalidatePath } from "next/cache";
import { audit } from "@/lib/audit";
import { requirePlatformAdmin } from "@/lib/auth/platform";
import { installDemoAgents } from "@/lib/demo-agents";
import { logOps } from "@/lib/ops";
import { loadOrg } from "@/lib/org";
import { syncVapi } from "@/lib/vapi-sync";
import type { ActionState } from "../../actions";

const ok = (msg: string): ActionState => ({ ok: msg, at: Date.now() });
const fail = (msg: string): ActionState => ({ error: msg, at: Date.now() });

/**
 * Saves the website demo bots permanently (agents + their knowledge in the database) in the platform owner's
 * workspace, then connects them to the voice service as permanent assistants. Platform owner only.
 */
export async function installDemoBots(_p: ActionState, fd: FormData): Promise<ActionState> {
  const admin = await requirePlatformAdmin();
  const org = await loadOrg(admin.orgId);
  if (!org?.usePlatformKeys) return fail("Only the platform owner's workspace holds the demo bots.");
  const reset = fd.get("reset") === "on";

  let result;
  try {
    result = await installDemoAgents(org, { userId: admin.id, reset });
  } catch (e) {
    await logOps("other", e, { orgId: org.id });
    return fail("The demo bots could not be saved. Please try again.");
  }

  // Voice: one permanent Vapi assistant per demo bot (needs the Vapi key and the public https APP_URL).
  let connected = 0;
  let voiceError = "";
  for (const id of result.agentIds) {
    try {
      await syncVapi(org, id);
      connected++;
    } catch (e) {
      voiceError = e instanceof Error ? e.message : "error";
      break;
    }
  }
  await audit(admin.orgId, admin.id, "demo_bots.install", undefined, undefined, { created: result.created, trained: result.trained, kept: result.kept, connected, reset });
  revalidatePath("/app/admin/demo-bots");
  revalidatePath("/app/agents");
  revalidatePath("/demo");

  const saved = `${result.agentIds.length} demo bots saved permanently (${result.created} new, ${result.trained} trained, ${result.kept} kept as they were).`;
  return connected === result.agentIds.length
    ? ok(`${saved} All connected to the voice service: the live voice call on /demo is on.`)
    : ok(`${saved} Voice not connected yet: ${voiceError} The text and browser-voice demo works already; press the button again after deploying.`);
}
