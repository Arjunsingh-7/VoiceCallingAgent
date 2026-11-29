import type { Metadata } from "next";
import Link from "@/components/PortalLink";
import { Bot, FlaskConical, KeyRound } from "lucide-react";
import { LANGUAGES, LLM_MODELS, VAPI_VOICES, VOICE_PRESETS } from "@/lib/agent-config";
import { agentById, defaultAgent, listAgents } from "@/lib/agents";
import { requireUser } from "@/lib/auth/guard";
import { callsAllowed, orgEntitlement } from "@/lib/billing/entitlement";
import { walletSummary } from "@/lib/wallet";
import { formatPaise } from "@/lib/wallet-math";
import { industryOf } from "@/lib/industries";
import { TEAM } from "@/lib/roles";
import { loadOrg, orgKeys } from "@/lib/org";
import { getSettings } from "@/lib/settings";
import { cn } from "@/lib/util";
import { Badge, Card, PageTitle } from "../_components/ui";
import { AgentTest } from "./DraftTest";
import { QuickTest } from "./QuickTest";

export const metadata: Metadata = { title: "Test call" };

export default async function TestCallPage({ searchParams }: { searchParams: Promise<{ agent?: string; mode?: string }> }) {
  const user = await requireUser(TEAM);
  const s = await getSettings(user.orgId);
  const org = (await loadOrg(user.orgId))!;
  const [keys, ent, wallet] = await Promise.all([orgKeys(org, s), orgEntitlement(user.orgId), walletSummary(user.orgId)]);
  const voiceReady = Boolean(keys.vapiApiKey);
  const platform = org.usePlatformKeys;
  const sp = await searchParams;
  const mode = sp.mode === "quick" ? "quick" : "agent";
  const agents = await listAgents(org);
  const picked = await agentById(org, Number(sp.agent) || null);
  const agent = picked?.active ? picked : await defaultAgent(org);

  const tab = (m: "agent" | "quick", label: string, Icon: typeof Bot) => (
    <Link
      href={m === "quick" ? "/app/test-call?mode=quick" : `/app/test-call?agent=${agent.id}`}
      aria-current={mode === m ? "page" : undefined}
      className={cn("inline-flex items-center gap-2 rounded-md px-3 py-1.5 text-sm font-semibold transition-colors", mode === m ? "bg-card-2 text-ink ring-1 ring-line" : "text-muted hover:text-ink")}
    >
      <Icon size={15} className={mode === m ? "text-primary" : ""} /> {label}
    </Link>
  );

  return (
    <>
      <PageTitle eyebrow="Calls" title="Test call" sub="Talk to an agent live in your browser before customers hear it — with one of your agents, or a quick test without creating one." />

      <nav aria-label="Test mode" className="mb-4 inline-flex flex-wrap gap-1 rounded-lg border border-line bg-card p-1">
        {tab("agent", "With an agent", Bot)}
        {tab("quick", "Without an agent (quick test)", FlaskConical)}
      </nav>

      {wallet && !wallet.unbilled && (
        <p className="mb-4 text-sm text-muted">
          Test calls use real minutes: {formatPaise(wallet.ratePaisePerMin)}/min from your wallet (balance <b className="text-ink">{formatPaise(wallet.balancePaise)}</b>
          {wallet.minutesLeft !== null && <> · about {wallet.minutesLeft} min</>}). <Link href="/app/billing" className="font-semibold text-primary hover:underline">Recharge</Link>
        </p>
      )}
      {!callsAllowed(ent) ? (
        <Card>
          <p className="text-sm text-ink-2">{ent.message ?? "Recharge your wallet to run test calls."}</p>
          <Link href="/app/billing" className="btn btn-sm mt-4">Recharge wallet</Link>
        </Card>
      ) : !voiceReady ? (
        <Card>
          <h2 className="flex items-center gap-2 font-semibold"><KeyRound size={16} className="text-primary" /> {platform ? "Add the Vapi private key" : "Voice service is being set up"}</h2>
          <p className="mt-2 text-sm text-ink-2">
            {platform ? (
              <>Save the platform&apos;s Vapi <b>private</b> key on the <Link href="/app/connections" className="font-semibold text-primary hover:underline">Connections</Link> page, then come back here.</>
            ) : (
              "Your workspace's calling line is being activated. Please contact support if this takes more than a few minutes."
            )}
          </p>
        </Card>
      ) : mode === "quick" ? (
        <QuickTest
          businessName={s.businessName}
          languages={LANGUAGES.map((l) => ({ id: l.id, label: l.label }))}
          voices={[
            { group: "Natural voices", options: VAPI_VOICES.map((v) => ({ id: `vapi:${v.id}`, label: v.label })) },
            { group: "Standard voices", options: VOICE_PRESETS.map((v) => ({ id: `azure:${v.id}`, label: v.label })) },
          ]}
          models={platform ? [...LLM_MODELS] : []}
        />
      ) : (
        <>
          {agents.length > 1 && (
            <nav aria-label="Choose an agent" className="scroll-thin mb-4 flex gap-1.5 overflow-x-auto pb-1">
              {agents.map((a) => (
                <Link key={a.id} href={`/app/test-call?agent=${a.id}`} aria-current={a.id === agent.id ? "page" : undefined}
                  className={cn("whitespace-nowrap rounded-md px-3 py-1.5 text-sm font-medium ring-1 transition-colors", a.id === agent.id ? "bg-primary text-on-primary ring-primary" : "bg-card text-ink-2 ring-line hover:ring-ink/25")}>
                  {a.name} <span className={a.id === agent.id ? "text-on-primary/70" : "text-muted"}>· {a.agentName}</span>
                </Link>
              ))}
            </nav>
          )}
          <p className="mb-3 flex flex-wrap items-center gap-2 text-sm text-muted">
            <span className="font-medium text-ink">{agent.name}</span> · {industryOf(agent.industry).name}
            {agent.vapiAssistantId ? (
              <Badge tone="green" dot>Connected · results saved as a browser test</Badge>
            ) : (
              <>
                <Badge tone="amber" dot>Not connected · draft test, saved as a browser test</Badge>
                <span className="text-xs">Tools (booking, CRM) switch on after <Link href={`/app/agents/${agent.id}`} className="font-semibold text-primary hover:underline">Connect</Link>.</span>
              </>
            )}
          </p>
          <AgentTest key={agent.id} agentId={agent.id} title={`${agent.agentName} · ${s.businessName}`} badge={agent.vapiAssistantId ? "Live · saved" : "Draft · saved as test"} />
        </>
      )}
    </>
  );
}
