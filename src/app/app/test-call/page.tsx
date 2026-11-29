import type { Metadata } from "next";
import Link from "next/link";
import { Bot, FlaskConical, KeyRound } from "lucide-react";
import { LANGUAGES, LLM_MODELS, VAPI_VOICES, VOICE_PRESETS } from "@/lib/agent-config";
import { agentById, defaultAgent, listAgents } from "@/lib/agents";
import { requireUser } from "@/lib/auth/guard";
import { orgEntitlement } from "@/lib/billing/entitlement";
import { industryOf } from "@/lib/industries";
import { TEAM } from "@/lib/roles";
import { loadOrg, orgKeys } from "@/lib/org";
import { getSettings } from "@/lib/settings";
import { cn } from "@/lib/util";
import { Badge, Card, PageTitle } from "../_components/ui";
import { DraftTest } from "./DraftTest";
import { QuickTest } from "./QuickTest";
import { TestCall } from "./TestCall";

export const metadata: Metadata = { title: "Test call" };

export default async function TestCallPage({ searchParams }: { searchParams: Promise<{ agent?: string; mode?: string }> }) {
  const user = await requireUser(TEAM);
  const s = await getSettings(user.orgId);
  const org = (await loadOrg(user.orgId))!;
  const publicKey = orgKeys(org, s).vapiPublicKey ?? "";
  const ent = await orgEntitlement(user.orgId);
  const sp = await searchParams;
  const mode = sp.mode === "quick" ? "quick" : "agent";
  const agents = await listAgents(org);
  const picked = await agentById(org, Number(sp.agent) || null);
  const agent = picked?.active ? picked : await defaultAgent(org);
  const variables = { businessName: s.businessName, agentName: agent.agentName, customerName: user.name.split(" ")[0], company: "", city: "", notes: "Browser test call by staff." };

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

      {!ent.active ? (
        <Card>
          <p className="text-sm text-ink-2">{ent.message ?? "Choose a plan to run test calls."}</p>
          <Link href="/app/billing" className="btn btn-sm mt-4">Choose a plan</Link>
        </Card>
      ) : !publicKey ? (
        <Card>
          <h2 className="flex items-center gap-2 font-semibold"><KeyRound size={16} className="text-primary" /> Add your Vapi public key</h2>
          <p className="mt-2 text-sm text-ink-2">
            Browser tests use your Vapi <b>public</b> key. Save it in <Link href="/app/settings" className="font-semibold text-primary hover:underline">Settings → Integrations</Link>, then come back here.
          </p>
        </Card>
      ) : mode === "quick" ? (
        <QuickTest
          publicKey={publicKey}
          businessName={s.businessName}
          languages={LANGUAGES.map((l) => ({ id: l.id, label: l.label }))}
          voices={[
            { group: "Natural (Vapi)", options: VAPI_VOICES.map((v) => ({ id: `vapi:${v.id}`, label: v.label })) },
            { group: "Standard (Azure)", options: VOICE_PRESETS.map((v) => ({ id: `azure:${v.id}`, label: v.label })) },
          ]}
          models={[...LLM_MODELS]}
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
                <Badge tone="amber" dot>Not connected · draft test, nothing saved</Badge>
                <span className="text-xs">Tools (booking, CRM) switch on after <Link href={`/app/agents/${agent.id}`} className="font-semibold text-primary hover:underline">Connect</Link>.</span>
              </>
            )}
          </p>
          {agent.vapiAssistantId ? (
            <TestCall key={agent.id} publicKey={publicKey} assistantId={agent.vapiAssistantId} variables={variables} title={`${agent.agentName} · ${s.businessName}`} badge="Live · saved" />
          ) : (
            <DraftTest key={agent.id} publicKey={publicKey} agentId={agent.id} variables={variables} title={`${agent.agentName} · ${s.businessName}`} />
          )}
        </>
      )}
    </>
  );
}
