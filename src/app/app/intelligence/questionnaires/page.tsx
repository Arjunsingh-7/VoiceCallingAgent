import type { Metadata } from "next";
import Link from "@/components/PortalLink";
import { ListChecks, Plus } from "lucide-react";
import { requireUser } from "@/lib/auth/guard";
import { orgEntitlement } from "@/lib/billing/entitlement";
import { listQuestionnaires } from "@/lib/intel-admin/questionnaires";
import { TEMPLATES } from "@/lib/intel/templates";
import { MANAGERS } from "@/lib/roles";
import { getSettings } from "@/lib/settings";
import { formatDate } from "@/lib/util";
import { Badge, Card, CardHeader, Empty, PageTitle } from "../../_components/ui";
import { IntelTabs, PlanGate } from "../_ui";
import { NewQuestionnaire } from "./NewQuestionnaire";

export const metadata: Metadata = { title: "Question builder" };

export default async function QuestionnairesPage() {
  const user = await requireUser(MANAGERS);
  const s = await getSettings(user.orgId);
  const [{ rows }, saved, ent] = await Promise.all([listQuestionnaires(user.db, { templates: false, take: 100 }), listQuestionnaires(user.db, { templates: true, take: 50 }), orgEntitlement(user.orgId)]);
  const templates = [
    ...saved.rows.map((t) => ({ id: t.id, name: t.name, industry: "general", description: t.description ?? "Saved template", questions: t.questions, saved: true })),
    ...TEMPLATES.map((t) => ({ id: t.id, name: t.name, industry: t.industry, description: t.description, questions: t.fields.length })),
  ];
  return (
    <>
      <PageTitle eyebrow="Intelligence" title="Question builder" sub="Decide what your agents ask and record on every call. Each answer is checked against its type, stored with the customer's own words, and used for lead scoring." />
      <IntelTabs current="questionnaires" canManage />
      {!ent.active && <PlanGate message={ent.message ?? "Choose a plan to continue."} />}

      <Card flush className="mb-5">
        <div className="p-5 pb-0 sm:p-6 sm:pb-0"><CardHeader title="Questionnaires" sub={`${rows.length} in this workspace`} icon={ListChecks} /></div>
        {rows.length ? (
          <ul className="divide-y divide-line">
            {rows.map((q) => (
              <li key={q.id}>
                <Link href={`/app/intelligence/questionnaires/${q.id}`} className="flex flex-wrap items-center gap-3 px-5 py-3.5 hover:bg-canvas sm:px-6">
                  <span className="min-w-0 flex-1">
                    <span className="block truncate font-semibold text-ink">{q.name}</span>
                    <span className="block truncate text-xs text-muted">{q.questions} question{q.questions === 1 ? "" : "s"} · {q.answers} answer{q.answers === 1 ? "" : "s"} recorded · updated {formatDate(q.updatedAt, s.timezone)}</span>
                  </span>
                  <span className="flex flex-wrap gap-1.5">
                    {q.agents.length ? q.agents.map((a) => <Badge key={a.id} tone="emerald">{a.name}</Badge>) : <Badge tone="grey">Not assigned</Badge>}
                    {!q.active && <Badge tone="grey">Paused</Badge>}
                  </span>
                </Link>
              </li>
            ))}
          </ul>
        ) : (
          <div className="p-5 sm:p-6"><Empty>No questionnaires yet. Start from a template below — it takes a minute to adapt.</Empty></div>
        )}
      </Card>

      <Card>
        <CardHeader title="New questionnaire" sub="Templates are copied into your workspace, so you can change anything" icon={Plus} />
        <NewQuestionnaire templates={templates} />
      </Card>
    </>
  );
}
