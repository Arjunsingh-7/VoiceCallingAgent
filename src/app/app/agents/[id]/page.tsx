import type { Metadata } from "next";
import Link from "@/components/PortalLink";
import { MAX_TRANSFER_TARGETS, parseTransferTargets } from "@/lib/transfer-targets";
import { notFound } from "next/navigation";
import { ArrowLeft, Bot, BookOpen, Globe2, Phone, Sparkles, Star } from "lucide-react";
import { CARTESIA_MODELS, ELEVENLABS_MODELS, LANGUAGES, SARVAM_MODELS, SARVAM_SPEAKERS, VAPI_VOICES, VOICE_PRESETS, VOICE_PROVIDERS, buildSystemPrompt } from "@/lib/agent-config";
import { LLM_PROVIDER_IDS } from "@/lib/ai/providers";
import { agentSettings } from "@/lib/agents";
import { knowledgeDigest } from "@/lib/knowledge/search";
import { questionnairePrompt } from "@/lib/intel/prompt";
import { questionnaireForAgent } from "@/lib/intel/questionnaire";
import { requireUser } from "@/lib/auth/guard";
import { INDUSTRIES, INDUSTRY_IDS, industryOf } from "@/lib/industries";
import { llmKey, loadOrg, orgKeys } from "@/lib/org";
import { providerSetup } from "@/lib/providers/state";
import { PROVIDERS, PROVIDER_LABEL } from "@/lib/providers/failover";
import { ADMINS, MANAGERS } from "@/lib/roles";
import { getSettings } from "@/lib/settings";
import { formatDateTime } from "@/lib/util";
import { ActionForm } from "../../_components/ActionForm";
import { Badge, Card, CardHeader, OutcomeBadge, PageTitle } from "../../_components/ui";
import { ConnectVapi } from "../../settings/ConnectVapi";
import { VoiceFields } from "../../settings/VoiceFields";
import { IndustryFields } from "./IndustryFields";
import { LlmFields } from "./LlmFields";
import { CuratedVoiceFields } from "./CuratedVoiceFields";
import { isPlatformAdmin } from "@/lib/auth/platform";
import { CURATED_VOICES, curatedVoice } from "@/lib/white-label";
import { deleteAgent, saveAgentConfig, setAgentActive, setAgentDemo, setDefaultAgent } from "../actions";

export const metadata: Metadata = { title: "Agent" };

const Field = ({ label, hint, children, wide = false }: { label: string; hint?: string; children: React.ReactNode; wide?: boolean }) => (
  <label className={wide ? "block sm:col-span-2" : "block"}>
    <span className="text-sm font-semibold">{label}</span>
    <span className="mt-1.5 block">{children}</span>
    {hint && <span className="mt-1 block text-xs text-muted">{hint}</span>}
  </label>
);

export default async function AgentPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ created?: string }> }) {
  const user = await requireUser();
  const { id: raw } = await params;
  const { created } = await searchParams;
  const id = Number(raw);
  if (!Number.isSafeInteger(id) || id <= 0) notFound();
  const agent = await user.db.agent.findUnique({ where: { id } });
  if (!agent) notFound();
  const teams = parseTransferTargets(agent.transferTargets);
  const shownTeams = Math.min(MAX_TRANSFER_TARGETS, Math.max(3, teams.length + 1));
  const org = (await loadOrg(user.orgId))!;
  const s = await getSettings(user.orgId);
  const keys = (await orgKeys(org, s));
  const canManage = MANAGERS.includes(user.role);
  const isAdmin = ADMINS.includes(user.role);
  const platform = await isPlatformAdmin(user);
  const ind = industryOf(agent.industry);
  const questionnaire = await questionnaireForAgent(user.db, agent.id);
  const prompt = buildSystemPrompt(
    agentSettings(agent, s), agent.industry, await knowledgeDigest({ id: org.id, db: org.db }, agent.id, 12_000, agent.isDemo),
    questionnaire?.fields.length ? questionnairePrompt(questionnaire) : null,
  );
  const [setup, docs, calls] = await Promise.all([
    providerSetup(org, agent),
    user.db.knowledgeDocument.findMany({ where: { agentId: id }, select: { id: true, title: true, status: true, _count: { select: { chunks: true } } }, orderBy: { id: "desc" }, take: 8 }),
    user.db.call.findMany({ where: { agentId: id }, orderBy: { startedAt: "desc" }, take: 6, select: { id: true, direction: true, startedAt: true, outcome: true, status: true, contact: { select: { name: true, phone: true } } } }),
  ]);

  return (
    <>
      <Link href="/app/agents" className="mb-4 inline-flex items-center gap-1.5 text-sm font-semibold text-primary"><ArrowLeft size={15} /> All agents</Link>
      <PageTitle eyebrow={ind.name} title={agent.name} sub={`Introduces itself as ${agent.agentName}. ${ind.tagline}`}>
        {agent.isDefault ? <Badge tone="blue"><Star size={11} /> default agent</Badge> : null}
        {!agent.active ? <Badge tone="grey">paused</Badge> : agent.vapiAssistantId ? <Badge tone="green" dot>{platform ? "connected" : "live"}</Badge> : <Badge tone="amber" dot>{platform ? "not connected" : "not activated"}</Badge>}
        {agent.isDemo && <Badge tone="violet">website demo</Badge>}
      </PageTitle>
      {created && <p role="status" className="mb-5 rounded-xl bg-emerald-50/80 px-4 py-3 text-sm text-emerald-900 ring-1 ring-emerald-600/15">Agent created from the {ind.name} template. {platform ? <>Check the voice and numbers below, then press <b>Connect / update Vapi</b>.</> : <>Check the voice and script below, then press <b>Activate agent</b>.</>}</p>}

      <div className="grid grid-cols-1 gap-5 xl:grid-cols-[minmax(0,1fr)_380px]">
        <div className="space-y-5">
          <Card>
            <CardHeader title="Agent & voice" sub="Industry script, language and a clear, steady voice" icon={Bot} />
            {canManage ? (
              <ActionForm action={saveAgentConfig} submit="Save agent">
                <input type="hidden" name="id" value={agent.id} />
                <div className="grid gap-4 sm:grid-cols-2">
                  <Field label="Label" hint="For your team, e.g. Real estate desk"><input name="name" defaultValue={agent.name} required maxLength={80} className="input" /></Field>
                  <Field label="Agent name" hint="The name it introduces itself with"><input name="agentName" defaultValue={agent.agentName} required maxLength={60} className="input" /></Field>
                  <IndustryFields
                    industries={INDUSTRY_IDS.map((i) => ({ id: i, name: INDUSTRIES[i].name }))}
                    industry={agent.industry}
                    customRole={agent.customRole ?? ""}
                    customGoals={agent.customGoals ?? ""}
                    customBooking={agent.customBooking ?? ""}
                  />
                  <Field label="Caller language" hint="Hindi is written in Devanagari for correct pronunciation">
                    <select name="language" defaultValue={agent.language} className="input">
                      {LANGUAGES.map((l) => <option key={l.id} value={l.id}>{l.label}</option>)}
                    </select>
                  </Field>
                </div>
                <div className="mt-4">
                  {platform ? (
                    <VoiceFields
                      providers={[...VOICE_PROVIDERS]}
                      vapiVoices={VAPI_VOICES}
                      azureVoices={VOICE_PRESETS.map((v) => ({ id: v.id, label: v.label }))}
                      elevenModels={[...ELEVENLABS_MODELS]}
                      cartesiaModels={[...CARTESIA_MODELS]}
                      sarvamSpeakers={SARVAM_SPEAKERS}
                      sarvamModels={SARVAM_MODELS}
                      sarvamReady={Boolean(keys.sarvamKey)}
                      initial={{ provider: agent.voiceProvider, voiceId: agent.voiceId, voiceModel: agent.voiceModel, speed: agent.voiceSpeed, backgroundSound: agent.backgroundSound }}
                    />
                  ) : (
                    <CuratedVoiceFields
                      voices={CURATED_VOICES}
                      initial={{ value: `${agent.voiceProvider}:${agent.voiceId}`, custom: !curatedVoice(`${agent.voiceProvider}:${agent.voiceId}`), speed: agent.voiceSpeed, backgroundSound: agent.backgroundSound }}
                    />
                  )}
                </div>
                <div className="mt-4 grid gap-4 sm:grid-cols-2">
                  {platform && <LlmFields provider={agent.llmProvider} model={agent.llmModel} keyed={LLM_PROVIDER_IDS.filter((p) => llmKey(keys, p))} />}
                  <Field label="General hand-over number (optional)" hint="Any person, when no team below fits. +E.164"><input name="transferNumber" defaultValue={agent.transferNumber ?? ""} placeholder="+919876543210" className="input" /></Field>
                  <Field label="Extra instructions" hint="Offers, tone, things to always or never say (max 4,000 characters)" wide>
                    <textarea name="agentInstructions" rows={4} maxLength={4000} defaultValue={agent.agentInstructions ?? ""} placeholder="e.g. Always mention our free site-visit pickup. Never discuss competitors." className="input" />
                  </Field>
                </div>
                <p className="eyebrow mb-1 mt-6 text-primary">Connect the caller to a person</p>
                <p className="mb-3 text-xs text-muted">
                  The agent offers &ldquo;For more details I can connect you to our Sales / Technical person&rdquo; and transfers only after the caller says yes.
                  Phone calls only (a browser test call cannot be transferred). Numbers are never read out to callers. Save, then press Activate / update.
                </p>
                <div className="space-y-2">
                  {Array.from({ length: MAX_TRANSFER_TARGETS }, (_, i) => {
                    const t = teams[i];
                    return (
                      <div key={i} className="grid gap-2 sm:grid-cols-[10rem_11rem_1fr]">
                        <input name={`transfer_name_${i}`} defaultValue={t?.name ?? ""} maxLength={40} placeholder={i === 0 ? "Sales" : i === 1 ? "Technical support" : "Team name"} aria-label={`Team ${i + 1} name`} className="input" />
                        <input name={`transfer_number_${i}`} defaultValue={t?.number ?? ""} maxLength={20} placeholder="+919876543210" aria-label={`Team ${i + 1} phone number`} className="input" />
                        <input name={`transfer_when_${i}`} defaultValue={t?.when ?? ""} maxLength={200} placeholder={i === 0 ? "Prices, offers, buying or a quote" : i === 1 ? "Installation, faults, technical questions" : "When should the AI connect to this team?"} aria-label={`Team ${i + 1}: when to connect`} className="input" />
                      </div>
                    );
                  }).slice(0, shownTeams)}
                  {shownTeams < MAX_TRANSFER_TARGETS && (
                    <details className="text-sm">
                      <summary className="cursor-pointer font-semibold text-primary">More teams</summary>
                      <div className="mt-2 space-y-2">
                        {Array.from({ length: MAX_TRANSFER_TARGETS }, (_, i) => i).slice(shownTeams).map((i) => (
                          <div key={i} className="grid gap-2 sm:grid-cols-[10rem_11rem_1fr]">
                            <input name={`transfer_name_${i}`} maxLength={40} placeholder="Team name" aria-label={`Team ${i + 1} name`} className="input" />
                            <input name={`transfer_number_${i}`} maxLength={20} placeholder="+919876543210" aria-label={`Team ${i + 1} phone number`} className="input" />
                            <input name={`transfer_when_${i}`} maxLength={200} placeholder="When should the AI connect to this team?" aria-label={`Team ${i + 1}: when to connect`} className="input" />
                          </div>
                        ))}
                      </div>
                    </details>
                  )}
                </div>
                {platform ? (
                  <>
                <p className="eyebrow mb-3 mt-6 text-primary">Phone numbers for this agent</p>
                    <div className="grid gap-4 sm:grid-cols-2">
                      <Field label="Twilio numbers" hint="+E.164, comma separated. Connect imports them into Vapi; calls to them reach this agent." wide>
                        <input name="twilioPhoneNumbers" defaultValue={agent.twilioPhoneNumbers ?? ""} placeholder="+14155550123" className="input" />
                      </Field>
                      <Field label="Vapi phone number ids" hint="Filled by Connect; or paste ids of numbers bought in Vapi"><input name="vapiPhoneNumbers" defaultValue={agent.vapiPhoneNumbers ?? ""} className="input font-mono text-[0.8rem]" /></Field>
                      <Field label="Vapi assistant id" hint="Filled by Connect; or paste your own"><input name="vapiAssistantId" defaultValue={agent.vapiAssistantId ?? ""} className="input font-mono text-[0.8rem]" /></Field>
                      <Field label="Dograh agent UUID" hint="Backup provider (optional)"><input name="dograhAgentUuid" defaultValue={agent.dograhAgentUuid ?? ""} className="input font-mono text-[0.8rem]" /></Field>
                      <Field label="Raya agent ID" hint="India +91 provider (from console.getraya.app, optional)"><input name="rayaAgentId" defaultValue={agent.rayaAgentId ?? ""} className="input font-mono text-[0.8rem]" /></Field>
                    </div>
                  </>
                ) : (
                  <p className="mt-5 rounded-lg bg-subtle/60 px-3 py-2 text-xs text-muted">
                    Phone numbers are set up by our team. See which number this agent answers on the <Link href="/app/numbers" className="font-semibold text-primary underline">Phone Numbers</Link> page.
                  </p>
                )}
              </ActionForm>
            ) : (
              <p className="text-sm text-muted">Only managers can edit agents.</p>
            )}
            <details className="mt-5">
              <summary className="cursor-pointer text-sm font-bold text-primary"><Sparkles size={14} className="mr-1 inline" /> Preview this agent&apos;s instructions</summary>
              <pre className="soft mt-3 max-h-80 overflow-auto whitespace-pre-wrap [overflow-wrap:anywhere] rounded-xl p-4 text-[0.75rem] leading-relaxed text-ink-2">{prompt}</pre>
            </details>
          </Card>

          <Card>
            <CardHeader title="Recent calls" sub="Calls this agent took or placed" icon={Phone} />
            {calls.length ? (
              <ul className="divide-y divide-line text-sm">
                {calls.map((c) => (
                  <li key={c.id}>
                    <Link href={`/app/calls/${c.id}`} className="flex items-center justify-between gap-3 py-2.5 hover:text-primary">
                      <span className="min-w-0 truncate">{c.contact?.name || c.contact?.phone || (c.direction === "WEB" ? "Browser test" : "Unknown")} <span className="text-xs text-muted">· {formatDateTime(c.startedAt, s.timezone)}</span></span>
                      <OutcomeBadge outcome={c.outcome} status={c.status} />
                    </Link>
                  </li>
                ))}
              </ul>
            ) : <p className="text-sm text-muted">No calls yet.</p>}
          </Card>
        </div>

        <div className="space-y-5">
          <Card>
            <CardHeader title="Go live" sub={platform ? "Creates or updates this agent's assistant and numbers in your Vapi" : "Puts this agent live with its latest voice, script and knowledge"} icon={Globe2} />
            {isAdmin ? (
              platform ? (
                <ConnectVapi disabled={!keys.vapiApiKey} agentId={agent.id} />
              ) : (
                <ConnectVapi disabled={!keys.vapiApiKey} agentId={agent.id} label={agent.vapiAssistantId ? "Update live agent" : "Activate agent"} disabledHint="Your calling line is being set up by our team. Please contact support if this takes long." />
              )
            ) : (
              <p className="text-sm text-muted">An admin activates agents.</p>
            )}
            {platform ? (
              <ul className="mt-4 space-y-2 text-sm">
                {PROVIDERS.map((p) => (
                  <li key={p} className="flex items-center justify-between gap-2">
                    <span className="font-semibold">{PROVIDER_LABEL[p]}</span>
                    {setup[p].configured ? <Badge tone="green" dot>ready</Badge> : <span className="min-w-0 text-right text-xs text-muted">Needs {setup[p].missing.join(", ")}</span>}
                  </li>
                ))}
              </ul>
            ) : (
              <p className="mt-4 flex items-center justify-between gap-2 text-sm">
                <span className="font-semibold">Status</span>
                {agent.vapiAssistantId ? <Badge tone="green" dot>live</Badge> : <Badge tone="amber" dot>not activated yet</Badge>}
              </p>
            )}
            <Link href={`/app/test-call?agent=${agent.id}`} className="btn btn-ghost btn-sm mt-4">Test this agent in the browser</Link>
          </Card>

          <Card>
            <CardHeader title="Knowledge" sub="Shared documents + this agent's own" icon={BookOpen} />
            {docs.length ? (
              <ul className="space-y-1.5 text-sm">
                {docs.map((d) => <li key={d.id} className="flex justify-between gap-2"><span className="truncate">{d.title}</span><span className="shrink-0 text-xs text-muted">{d._count.chunks} passages{d.status !== "ACTIVE" ? " · archived" : ""}</span></li>)}
              </ul>
            ) : <p className="text-sm text-muted">No documents only for this agent. It uses the shared ones.</p>}
            <Link href={`/app/knowledge?agent=${agent.id}`} className="btn btn-ghost btn-sm mt-4">Add or test knowledge</Link>
          </Card>

          {canManage && (
            <Card>
              <CardHeader title="Manage" />
              <div className="flex flex-wrap gap-2">
                {!agent.isDefault && agent.active && (
                  <form action={setDefaultAgent}><input type="hidden" name="id" value={agent.id} /><button className="btn btn-ghost btn-sm"><Star size={14} /> Make default</button></form>
                )}
                {!agent.isDefault && (
                  <form action={setAgentActive}><input type="hidden" name="id" value={agent.id} /><input type="hidden" name="on" value={agent.active ? "0" : "1"} /><button className="btn btn-ghost btn-sm">{agent.active ? "Pause agent" : "Resume agent"}</button></form>
                )}
                {isAdmin && org.usePlatformKeys && agent.active && (
                  <form action={setAgentDemo}><input type="hidden" name="id" value={agent.id} /><input type="hidden" name="on" value={agent.isDemo ? "0" : "1"} /><button className="btn btn-ghost btn-sm">{agent.isDemo ? "Remove from website demo" : "Use in website demo"}</button></form>
                )}
                {isAdmin && !agent.isDefault && (
                  <form action={deleteAgent}><input type="hidden" name="id" value={agent.id} /><button className="btn btn-danger btn-sm">Delete agent</button></form>
                )}
              </div>
              <p className="mt-3 text-xs text-muted">
                {agent.isDefault ? "The default agent takes calls no other agent claims and calls contacts without an agent. Make another agent the default to pause this one." : "Deleting keeps its calls, contacts and documents (they move to the default agent / shared)."}
                {org.usePlatformKeys && " Website demo: this agent answers visitors on /demo for its industry (3-minute calls on your Vapi credit)."}
              </p>
            </Card>
          )}
        </div>
      </div>
    </>
  );
}
