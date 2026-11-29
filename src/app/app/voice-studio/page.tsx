import type { Metadata } from "next";
import Link from "@/components/PortalLink";
import { CARTESIA_MODELS, ELEVENLABS_MODELS, SARVAM_MODELS, SARVAM_SPEAKERS, VAPI_VOICES, VOICE_PRESETS } from "@/lib/agent-config";
import { agentById, agentSettings, defaultAgent, listAgents } from "@/lib/agents";
import { requireUser } from "@/lib/auth/guard";
import { isPlatformAdmin } from "@/lib/auth/platform";
import { loadOrg, orgKeys } from "@/lib/org";
import { MANAGERS } from "@/lib/roles";
import { getSettings } from "@/lib/settings";
import { cn } from "@/lib/util";
import { PageTitle } from "../_components/ui";
import { VoiceStudio, type VoiceCard } from "./VoiceStudio";

export const metadata: Metadata = { title: "Voice Studio" };

/** "Naina · Indian English + Hindi · female (recommended)" → name, accent, gender. */
function describe(label: string) {
  const [name, accent = "", rest = ""] = label.split(" · ");
  return { name, accent, gender: rest.replace(/\s*\(.*\)$/, ""), recommended: /recommended/i.test(rest) };
}

export default async function VoiceStudioPage({ searchParams }: { searchParams: Promise<{ agent?: string }> }) {
  const user = await requireUser(MANAGERS);
  const org = (await loadOrg(user.orgId))!;
  const s = await getSettings(user.orgId);
  const agents = await listAgents(org);
  const picked = await agentById(org, Number((await searchParams).agent) || null);
  const agent = picked?.active ? picked : await defaultAgent(org);
  const keys = (await orgKeys(org, s));
  const platform = await isPlatformAdmin(user);

  const vapi: VoiceCard[] = VAPI_VOICES.map((v) => ({ provider: "vapi", voiceId: v.id, ...describe(v.label) }));
  const azure: VoiceCard[] = VOICE_PRESETS.map((v) => ({ provider: "azure", voiceId: v.id, ...describe(v.label), recommended: false }));

  return (
    <div className="-mx-4 bg-canvas px-4 sm:-mx-6 sm:px-6 lg:-mx-8 lg:px-8">
      <PageTitle eyebrow="Agents" title="Voice Studio" sub="Listen to each voice and choose how your agent sounds. Natural voices sound like a real front-desk person; play a sample before you decide." />
      {agents.length > 1 && (
        <nav aria-label="Choose an agent" className="mb-5 flex flex-wrap gap-2">
          {agents.map((a) => (
            <Link key={a.id} href={`/app/voice-studio?agent=${a.id}`} aria-current={a.id === agent.id ? "page" : undefined}
              className={cn("rounded-lg border px-3.5 py-1.5 text-sm font-semibold transition-colors", a.id === agent.id ? "border-primary bg-active text-ink" : "border-line bg-card text-ink-2 hover:border-ink/20")}>
              {a.name} <span className="font-normal text-muted">· {a.agentName}</span>
            </Link>
          ))}
        </nav>
      )}
      <VoiceStudio
        key={agent.id}
        agentId={agent.id}
        agentName={agent.name}
        settings={agentSettings(agent, s)}
        current={{ provider: agent.voiceProvider, voiceId: agent.voiceId, voiceModel: agent.voiceModel }}
        voiceReady={Boolean(keys.vapiApiKey)}
        platform={platform}
        vapiVoices={vapi}
        azureVoices={azure}
        elevenModels={[...ELEVENLABS_MODELS]}
        cartesiaModels={[...CARTESIA_MODELS]}
        sarvamSpeakers={platform ? SARVAM_SPEAKERS : []}
        sarvamModels={platform ? SARVAM_MODELS : []}
        sarvamReady={platform && Boolean(keys.sarvamKey)}
      />
    </div>
  );
}
