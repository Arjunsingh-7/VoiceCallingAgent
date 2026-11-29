"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { CARTESIA_MODELS, ELEVENLABS_MODELS, SARVAM_MODELS, SARVAM_SPEAKERS, VAPI_VOICES, VOICE_PRESETS, sarvamLanguage } from "@/lib/agent-config";
import { sarvamSpeak } from "@/lib/ai/test-keys";
import { loadOrg, orgKeys } from "@/lib/org";
import { getSettings } from "@/lib/settings";
import { audit } from "@/lib/audit";
import { requireUser } from "@/lib/auth/guard";
import { MANAGERS } from "@/lib/roles";

export type VoiceState = { ok?: string; error?: string; at?: number } | undefined;

const Input = z.object({
  agentId: z.coerce.number().int().positive(),
  voiceProvider: z.enum(["vapi", "11labs", "cartesia", "sarvam", "azure"]),
  voiceId: z.string().trim().min(2, "Enter the voice id").max(80).regex(/^[\w.-]+$/, "Voice id: letters, numbers, dots and dashes"),
  voiceModel: z.string().trim().max(40).regex(/^[\w.:-]*$/),
});

/** "Use this voice": sets the agent's voice. Vapi / Azure voices must be from the list; models must match the provider. */
export async function saveVoice(_p: VoiceState, fd: FormData): Promise<VoiceState> {
  const user = await requireUser(MANAGERS);
  const parsed = Input.safeParse({
    agentId: fd.get("agentId"),
    voiceProvider: String(fd.get("voiceProvider") ?? ""),
    voiceId: String(fd.get("voiceId") ?? ""),
    voiceModel: String(fd.get("voiceModel") ?? ""),
  });
  if (!parsed.success) return { error: parsed.error.issues.map((i) => i.message).join(" · "), at: Date.now() };
  const d = parsed.data;
  if (d.voiceProvider === "vapi" && !VAPI_VOICES.some((v) => v.id === d.voiceId)) return { error: "Choose a voice from the list.", at: Date.now() };
  if (d.voiceProvider === "azure" && !VOICE_PRESETS.some((v) => v.id === d.voiceId)) return { error: "Choose a voice from the list.", at: Date.now() };
  if (d.voiceProvider === "sarvam" && !SARVAM_SPEAKERS.some((v) => v.id === d.voiceId)) return { error: "Choose a Sarvam voice from the list.", at: Date.now() };
  const models: readonly { id: string }[] = d.voiceProvider === "11labs" ? ELEVENLABS_MODELS : d.voiceProvider === "cartesia" ? CARTESIA_MODELS : d.voiceProvider === "sarvam" ? SARVAM_MODELS : [];
  const voiceModel = models.length ? (models.some((m) => m.id === d.voiceModel) ? d.voiceModel : models[0].id) : null;
  // Tenant-scoped: an agent of another workspace is simply not found.
  const agent = await user.db.agent.findUnique({ where: { id: d.agentId }, select: { id: true, name: true, vapiAssistantId: true } });
  if (!agent) return { error: "Agent not found.", at: Date.now() };
  await user.db.agent.update({ where: { id: agent.id }, data: { voiceProvider: d.voiceProvider, voiceId: d.voiceId, voiceModel } });
  await audit(user.orgId, user.id, "agent.voice", "Agent", agent.id, { voice: `${d.voiceProvider}:${d.voiceId}`, model: voiceModel });
  revalidatePath("/app/voice-studio");
  revalidatePath(`/app/agents/${agent.id}`);
  return {
    ok: agent.vapiAssistantId
      ? `${agent.name} now uses ${d.voiceId}. Press “Connect / update Vapi” on the agent page to apply it to live calls.`
      : `${agent.name} now uses ${d.voiceId}. Connect the agent to Vapi to use it on calls.`,
    at: Date.now(),
  };
}

export type SampleState = { wav?: string; error?: string };

const SampleInput = z.object({
  agentId: z.coerce.number().int().positive(),
  speaker: z.string().refine((v) => SARVAM_SPEAKERS.some((x) => x.id === v), "Choose a Sarvam voice."),
  model: z.string().refine((v) => SARVAM_MODELS.some((x) => x.id === v), "Choose a Sarvam model."),
});

/**
 * A Sarvam sample, spoken by Sarvam with the workspace's own key (from Connections) and played in the
 * browser. Only the audio reaches the browser, never the key. Text is the agent's fixed sample line.
 */
export async function sarvamSample(input: { agentId: number; speaker: string; model: string }): Promise<SampleState> {
  const user = await requireUser(MANAGERS);
  const parsed = SampleInput.safeParse(input);
  if (!parsed.success) return { error: parsed.error.issues.map((i) => i.message).join(" · ") };
  const org = await loadOrg(user.orgId);
  if (!org) return { error: "Workspace not found." };
  const s = await getSettings(user.orgId);
  const key = orgKeys(org, s).sarvamKey;
  if (!key) return { error: "Save your Sarvam key on the Connections page to play Sarvam voices." };
  const agent = await user.db.agent.findUnique({ where: { id: parsed.data.agentId }, select: { agentName: true, language: true } });
  if (!agent) return { error: "Agent not found." };
  const speakerName = SARVAM_SPEAKERS.find((x) => x.id === parsed.data.speaker)?.label ?? agent.agentName;
  const text = agent.language === "en"
    ? `Hi, thanks for calling ${s.businessName}, this is ${speakerName}. How can I help you today?`
    : `नमस्ते! ${s.businessName} में आपका स्वागत है, मेरा नाम ${speakerName} है। बताइए, आज मैं आपकी क्या मदद करूँ?`;
  return sarvamSpeak(key, { text, speaker: parsed.data.speaker, model: parsed.data.model, language: sarvamLanguage(agent.language) });
}
