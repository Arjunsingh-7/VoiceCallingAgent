import type { Metadata } from "next";
import Link from "@/components/PortalLink";
import { Bot, Globe2, Phone, Plus, Star } from "lucide-react";
import { industryIcon } from "@/components/industry-icons";
import { LANGUAGES } from "@/lib/agent-config";
import { MAX_AGENTS, listAgents, splitList } from "@/lib/agents";
import { requireUser } from "@/lib/auth/guard";
import { INDUSTRIES, INDUSTRY_IDS, industryOf } from "@/lib/industries";
import { loadOrg, orgKeys } from "@/lib/org";
import { MANAGERS, ADMINS } from "@/lib/roles";
import { getSettings } from "@/lib/settings";
import { Badge, Card, CardHeader, Empty, PageTitle } from "../_components/ui";
import { ConnectVapi } from "../settings/ConnectVapi";
import { isPlatformAdmin } from "@/lib/auth/platform";
import { NewAgentForm } from "./NewAgentForm";

export const metadata: Metadata = { title: "Agents" };

export default async function AgentsPage() {
  const user = await requireUser();
  const org = (await loadOrg(user.orgId))!;
  const s = await getSettings(user.orgId);
  const keys = (await orgKeys(org, s));
  const canManage = MANAGERS.includes(user.role);
  const isAdmin = ADMINS.includes(user.role);
  const platform = await isPlatformAdmin(user);
  const agents = await listAgents(org, { includeInactive: true });
  const counts = await user.db.call.groupBy({ by: ["agentId"], _count: true, where: { isTest: false } });
  const docs = await user.db.knowledgeDocument.groupBy({ by: ["agentId"], _count: true, where: { status: "ACTIVE" } });
  const callsOf = (id: number) => counts.find((c) => c.agentId === id)?._count ?? 0;
  const docsOf = (id: number) => docs.find((c) => c.agentId === id)?._count ?? 0;
  const shared = docs.find((c) => c.agentId === null)?._count ?? 0;

  return (
    <>
      <PageTitle eyebrow="Workspace" title="Agents" sub="Run several voice agents from one workspace — for example a real-estate desk and a travel desk. Each has its own industry script, voice, language, phone numbers and (optional) knowledge.">
        {isAdmin && (platform
          ? <ConnectVapi disabled={!keys.vapiApiKey} label="Connect all agents" />
          : <ConnectVapi disabled={!keys.vapiApiKey} label="Activate / update all agents" disabledHint="Your calling line is being set up by our team." />)}
      </PageTitle>

      <div className="grid gap-4 md:grid-cols-2 2xl:grid-cols-3">
        {agents.map((a) => {
          const Icon = industryIcon(a.industry);
          const numbers = splitList(a.twilioPhoneNumbers);
          return (
            <Link key={a.id} href={`/app/agents/${a.id}`} className="glass group block rounded-xl p-5 transition-colors hover:border-field-line">
              <div className="flex items-start gap-3">
                <span className="grid h-11 w-11 shrink-0 place-items-center rounded-lg bg-subtle text-primary ring-1 ring-line"><Icon size={20} /></span>
                <div className="min-w-0 flex-1">
                  <p className="truncate font-bold text-ink group-hover:text-primary">{a.name}</p>
                  <p className="text-xs text-muted">{industryOf(a.industry).name} · speaks as <b className="text-ink-2">{a.agentName}</b></p>
                </div>
                {a.isDefault && <Badge tone="blue"><Star size={11} /> default</Badge>}
              </div>
              <div className="mt-4 flex flex-wrap gap-1.5">
                {!a.active ? <Badge tone="grey">paused</Badge> : a.vapiAssistantId ? <Badge tone="green" dot>{platform ? "connected" : "live"}</Badge> : <Badge tone="amber" dot>{platform ? "not connected" : "not activated"}</Badge>}
                <Badge tone="sky"><Globe2 size={11} /> {LANGUAGES.find((l) => l.id === a.language)?.label.split(" (")[0] ?? a.language}</Badge>
                {a.isDemo && <Badge tone="violet">website demo</Badge>}
              </div>
              <dl className="mt-4 grid grid-cols-3 gap-2 text-center text-xs">
                <div className="soft rounded-xl py-2"><dt className="text-muted">Calls</dt><dd className="text-base font-bold text-ink">{callsOf(a.id)}</dd></div>
                <div className="soft rounded-xl py-2"><dt className="text-muted">Own docs</dt><dd className="text-base font-bold text-ink">{docsOf(a.id)}</dd></div>
                <div className="soft rounded-xl py-2"><dt className="text-muted">Numbers</dt><dd className="text-base font-bold text-ink">{numbers.length}</dd></div>
              </dl>
              {numbers.length > 0 && <p className="mt-3 flex items-center gap-1.5 truncate text-xs text-muted"><Phone size={12} /> {numbers.join(", ")}</p>}
            </Link>
          );
        })}
        {!agents.length && <Empty>No agents yet.</Empty>}
      </div>
      <p className="mt-3 text-xs text-muted">Every agent also uses the {shared} shared knowledge document{shared === 1 ? "" : "s"}. Calls nothing else claims go to the default agent.</p>

      {canManage && agents.length < MAX_AGENTS && (
        <Card className="mt-6">
          <CardHeader title="Add an agent" sub="Start from an industry template — script, questions, booking rules and a starter FAQ are ready" icon={Plus} />
          <NewAgentForm industries={INDUSTRY_IDS.map((id) => ({ id, name: INDUSTRIES[id].name, tagline: INDUSTRIES[id].tagline, agentName: INDUSTRIES[id].agentName }))} />
        </Card>
      )}
      {!canManage && <p className="mt-6 flex items-center gap-2 text-sm text-muted"><Bot size={16} /> Managers can add and edit agents.</p>}
    </>
  );
}
