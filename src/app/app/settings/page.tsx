import type { Metadata } from "next";
import Link from "@/components/PortalLink";
import { Bot, Building2, Clock, KeyRound, Link2, Shuffle, Wallet } from "lucide-react";
import { isPlatformAdmin } from "@/lib/auth/platform";
import { requireUser } from "@/lib/auth/guard";
import { masked } from "@/lib/crypto";
import { loadOrg, orgKeys } from "@/lib/org";
import { PROVIDERS, PROVIDER_LABEL } from "@/lib/providers/failover";
import { providerSetup, providerStates } from "@/lib/providers/state";
import { ADMINS, MANAGERS } from "@/lib/roles";
import { getSettings } from "@/lib/settings";
import { siteUrl } from "@/lib/site";
import { formatDateTime } from "@/lib/util";
import { ActionForm } from "../_components/ActionForm";
import { Badge, Card, CardHeader, PageTitle } from "../_components/ui";
import { rotateWebhookSecret, saveBusiness, saveCallingRules, saveIntegrations, useProviderAgain } from "../actions";
import { ConnectVapi } from "./ConnectVapi";

export const metadata: Metadata = { title: "Settings" };

const Field = ({ label, hint, children, wide = false }: { label: string; hint?: string; children: React.ReactNode; wide?: boolean }) => (
  <label className={wide ? "block sm:col-span-2" : "block"}>
    <span className="text-sm font-semibold">{label}</span>
    <span className="mt-1.5 block">{children}</span>
    {hint && <span className="mt-1 block text-xs text-muted">{hint}</span>}
  </label>
);

export default async function SettingsPage() {
  const user = await requireUser(MANAGERS);
  const org = (await loadOrg(user.orgId))!;
  const s = await getSettings(user.orgId);
  const keys = (await orgKeys(org, s));
  const isAdmin = ADMINS.includes(user.role);
  const platform = await isPlatformAdmin(user);
  const app = siteUrl();
  const [setup, states] = await Promise.all([providerSetup(org), providerStates(org)]);
  const now = new Date();
  const agentCount = await user.db.agent.count({ where: { active: true } });
  const hooks = `${app}/api/hooks/${org.publicKey}`;
  const savedKey = (v: string | null, label: string) => (v ? `${label} saved (${masked(v)}) · leave empty to keep, “-” to remove` : `${label} not saved yet`);

  return (
    <>
      <PageTitle eyebrow="Admin" title="Settings" sub={platform ? "Business details, calling rules and integrations. Everything here belongs to this workspace only; API keys are stored encrypted." : "Business details and calling rules. Everything here belongs to this workspace only."} />
      <div className="grid grid-cols-1 gap-5 xl:grid-cols-[minmax(0,1fr)_380px]">
        <div className="space-y-5">
          <Card>
            <CardHeader title="Business" sub="Shared by all your agents" icon={Building2} />
            <ActionForm action={saveBusiness} submit="Save business details">
              <div className="grid gap-4 sm:grid-cols-2">
                <Field label="Business name" hint="Spoken by every agent"><input name="businessName" defaultValue={s.businessName} required className="input" /></Field>
                <Field label="Follow-up promise (hours)" hint="“Our team will get back within … hours”"><input name="followUpHours" type="number" min={1} max={168} defaultValue={s.followUpHours} className="input" /></Field>
                <Field label="Default country code"><input name="defaultCountry" defaultValue={s.defaultCountry} className="input" /></Field>
                <Field label="Time zone" hint="IANA name, e.g. Asia/Kolkata"><input name="timezone" defaultValue={s.timezone} className="input" /></Field>
              </div>
            </ActionForm>
            <p className="mt-4 text-sm text-muted">
              <Bot size={14} className="mr-1 inline text-primary" /> Industry, voice, language, instructions and phone numbers are set per agent on the{" "}
              <Link href="/app/agents" className="font-semibold text-primary underline">Agents</Link> page ({agentCount} agent{agentCount === 1 ? "" : "s"}).
            </p>
          </Card>

          <Card>
            <CardHeader title="Outbound calling rules" icon={Clock} />
            <ActionForm action={saveCallingRules} submit="Save rules">
              <div className="grid gap-4 sm:grid-cols-2">
                <Field label="Calling hours start"><input name="callingStart" type="time" defaultValue={s.callingStart} className="input" /></Field>
                <Field label="Calling hours end"><input name="callingEnd" type="time" defaultValue={s.callingEnd} className="input" /></Field>
                <Field label="Max attempts per contact"><input name="maxAttempts" type="number" min={1} max={10} defaultValue={s.maxAttempts} className="input" /></Field>
                <Field label="Retry gap (minutes)" hint="After no answer / busy / voicemail"><input name="retryGapMinutes" type="number" min={15} defaultValue={s.retryGapMinutes} className="input" /></Field>
                <Field label="Calls at the same time" hint={platform ? "Your provider's line limit" : "How many outbound calls run at once"}><input name="maxConcurrent" type="number" min={1} max={200} defaultValue={s.maxConcurrent} className="input" /></Field>
                {platform && <Field label="Monthly budget (USD)" hint="Dialer pauses at this"><input name="monthlyBudgetUsd" type="number" min={0} defaultValue={s.monthlyBudgetUsd} className="input" /></Field>}
              </div>
              <label className="mt-4 flex items-start gap-2 text-sm font-semibold"><input type="checkbox" name="outboundEnabled" defaultChecked={s.outboundEnabled} className="mt-0.5" /> Automatic outbound calling is on</label>
            </ActionForm>
          </Card>

          {!platform && (
            <Card>
              <CardHeader title="Calling minutes" sub="Prepaid wallet · pay only for the minutes your agents talk" icon={Wallet} />
              <p className="text-sm text-ink-2">
                No API keys or provider accounts are needed: phone lines, voices and AI are included and managed by our team. Every call is charged per minute from your wallet.
              </p>
              {isAdmin && <Link href="/app/billing" className="btn btn-sm mt-4">Open wallet &amp; billing</Link>}
            </Card>
          )}

          {isAdmin && platform && (
            <Card>
              <CardHeader title="Integrations" sub="Your own Vapi, Twilio and Dograh accounts. Secret fields are write-only." icon={KeyRound}>
                <Link href="/app/connections" className="btn btn-ghost btn-sm">All API keys →</Link>
              </CardHeader>
              <p className="mb-4 rounded-lg bg-subtle/60 px-3 py-2 text-xs text-muted">
                AI models (OpenAI, Claude, Gemini, Groq, OpenRouter, DeepSeek), voices (ElevenLabs, Cartesia, Sarvam), Deepgram, Vonage and Telnyx keys, with free-tier notes and a Test button for each, are on the <Link href="/app/connections" className="font-semibold text-primary">Connections</Link> page.
              </p>
              <ActionForm action={saveIntegrations} submit="Save integrations">
                <p className="eyebrow mb-3 text-primary">Vapi (voice agent)</p>
                <div className="grid gap-4 sm:grid-cols-2">
                  <Field label="Private API key" hint={savedKey(keys.vapiApiKey, "Key")}><input name="vapiApiKey" type="password" autoComplete="off" placeholder="Paste to save or replace" className="input font-mono text-[0.8rem]" /></Field>
                  <Field label="Public key" hint="For browser test calls"><input name="vapiPublicKey" defaultValue={s.vapiPublicKey ?? ""} autoComplete="off" className="input font-mono text-[0.8rem]" /></Field>
                </div>
                <p className="eyebrow mb-3 mt-6 text-primary">Twilio (phone numbers)</p>
                <div className="grid gap-4 sm:grid-cols-2">
                  <Field label="Account SID"><input name="twilioAccountSid" defaultValue={s.twilioAccountSid ?? ""} autoComplete="off" placeholder="AC…" className="input font-mono text-[0.8rem]" /></Field>
                  <Field label="Auth token" hint={savedKey(keys.twilioAuthToken, "Token")}><input name="twilioAuthToken" type="password" autoComplete="off" className="input font-mono text-[0.8rem]" /></Field>
                </div>
                <p className="eyebrow mb-3 mt-6 text-primary">Dograh (backup voice provider, optional)</p>
                <div className="grid gap-4 sm:grid-cols-2">
                  <Field label="Dograh API key" hint={savedKey(keys.dograhApiKey, "Key")}><input name="dograhApiKey" type="password" autoComplete="off" className="input font-mono text-[0.8rem]" /></Field>
                  <Field label="Dograh base URL"><input name="dograhBaseUrl" defaultValue={s.dograhBaseUrl} className="input font-mono text-[0.8rem]" /></Field>
                  <Field label="Dograh inbound URL"><input name="dograhInboundUrl" defaultValue={s.dograhInboundUrl} className="input font-mono text-[0.75rem]" /></Field>
                  <Field label="Telephony config id" hint="Optional"><input name="dograhTelephonyConfigId" inputMode="numeric" defaultValue={s.dograhTelephonyConfigId ?? ""} className="input" /></Field>
                  <Field label="From-number id" hint="Optional"><input name="dograhFromNumberId" inputMode="numeric" defaultValue={s.dograhFromNumberId ?? ""} className="input" /></Field>
                </div>
                <p className="eyebrow mb-3 mt-6 text-primary">Raya (India +91 voice platform, optional)</p>
                <div className="grid gap-4 sm:grid-cols-3">
                  <Field label="Raya API key" hint={savedKey(keys.rayaApiKey, "Key")}><input name="rayaApiKey" type="password" autoComplete="off" className="input font-mono text-[0.8rem]" /></Field>
                  <Field label="Raya base URL"><input name="rayaBaseUrl" defaultValue={s.rayaBaseUrl} className="input font-mono text-[0.8rem]" /></Field>
                  <Field label="Default country code" hint="91 for India"><input name="rayaCountryCode" inputMode="numeric" defaultValue={s.rayaCountryCode} className="input font-mono text-[0.8rem]" /></Field>
                </div>
                <p className="eyebrow mb-3 mt-6 text-primary">Failover &amp; inbound</p>
                <div className="grid gap-4 sm:grid-cols-2">
                  <Field label="Provider order" hint="The next provider takes over when one fails">
                    <select name="providerOrder" defaultValue={s.providerOrder} className="input">
                      <option value="vapi,dograh">Vapi → Dograh</option>
                      <option value="vapi,dograh,raya">Vapi → Dograh → Raya</option>
                      <option value="vapi,raya">Vapi → Raya</option>
                      <option value="raya,vapi,dograh">Raya → Vapi → Dograh</option>
                      <option value="raya,vapi">Raya → Vapi</option>
                      <option value="dograh,vapi">Dograh → Vapi</option>
                      <option value="raya">Raya only</option>
                      <option value="vapi">Vapi only</option>
                      <option value="dograh">Dograh only</option>
                    </select>
                  </Field>
                  <Field label="Vapi inbound URL" hint="Filled by Connect"><input name="vapiInboundUrl" defaultValue={s.vapiInboundUrl ?? ""} className="input font-mono text-[0.75rem]" /></Field>
                </div>
                <label className="mt-4 flex items-start gap-2 text-sm font-semibold"><input type="checkbox" name="inboundRouter" defaultChecked={s.inboundRouter} className="mt-0.5" /> Route inbound calls through this app (inbound failover to Dograh)</label>
              </ActionForm>
              <div className="mt-6 border-t border-line pt-5">
                <p className="text-sm font-bold">Connect your agent</p>
                <p className="mb-3 mt-1 text-xs text-muted">Creates or updates the tools and one assistant per agent (its industry, language and voice), and imports each agent&apos;s Twilio numbers into your Vapi account. Phone numbers are added per agent on the Agents page.</p>
                <ConnectVapi disabled={!keys.vapiApiKey} label="Connect all agents" />
              </div>
            </Card>
          )}
        </div>

        <div className="space-y-5">
          {platform && <Card>
            <CardHeader title="Provider health" sub="Default agent · credits run out → 6 h rest · bad key → 30 min · outage → 5 min" icon={Shuffle} />
            <ul className="space-y-3 text-sm">
              {PROVIDERS.map((p) => {
                const st = states[p];
                const resting = st?.cooldownUntil && st.cooldownUntil > now;
                return (
                  <li key={p} className="soft rounded-xl px-4 py-3">
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-bold">{PROVIDER_LABEL[p]}</span>
                      {!setup[p].configured ? <span className="min-w-0 text-right text-xs text-muted">Needs {setup[p].missing.join(", ")}</span> : resting ? <Badge tone="amber" dot>resting until {formatDateTime(st!.cooldownUntil!, s.timezone)}</Badge> : <Badge tone="green" dot>ready</Badge>}
                    </div>
                    {st?.lastError && <p className="mt-1.5 break-words text-xs text-muted">Last error ({st.lastErrorKind}) {st.lastErrorAt ? formatDateTime(st.lastErrorAt, s.timezone) : ""}: {st.lastError}</p>}
                    {st?.lastOkAt && <p className="mt-0.5 text-xs text-muted">Last good call {formatDateTime(st.lastOkAt, s.timezone)}</p>}
                    {resting && <form action={useProviderAgain} className="mt-2"><input type="hidden" name="provider" value={p} /><button className="btn btn-ghost btn-sm">Use again now</button></form>}
                  </li>
                );
              })}
            </ul>
          </Card>}
          {isAdmin && platform && (
            <Card>
              <CardHeader title="Your webhook URLs" sub="Unique to this workspace" icon={Link2} />
              <ul className="space-y-2 text-xs">
                {[["Vapi server URL", `${hooks}/vapi`], ["Dograh webhook node", `${hooks}/dograh`], ["Dograh HTTP tools", `${hooks}/dograh/tools/<tool name>`], ["Raya webhook URL", `${hooks}/raya`], ["Raya HTTP tools", `${hooks}/raya/tools/<tool name>`], ["Twilio voice URL (router)", `${hooks}/twilio`]].map(([k, v]) => (
                  <li key={k}><p className="font-bold text-ink-2">{k}</p><p className="soft mt-1 break-all rounded-lg px-2.5 py-1.5 font-mono">{v}</p></li>
                ))}
              </ul>
              <details className="mt-4 text-xs">
                <summary className="cursor-pointer font-bold text-primary">Show webhook secret (Bearer token)</summary>
                <p className="soft mt-2 break-all rounded-lg px-2.5 py-1.5 font-mono">{keys.webhookSecret ?? "— press Connect to create one —"}</p>
                <p className="mt-1 text-muted">Connect sets this up in Vapi automatically. Paste it only into your own Dograh credentials.</p>
              </details>
              <form action={rotateWebhookSecret} className="mt-3"><button className="btn btn-ghost btn-sm">Rotate secret</button></form>
            </Card>
          )}
        </div>
      </div>
    </>
  );
}
