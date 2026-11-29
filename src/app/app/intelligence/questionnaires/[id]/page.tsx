import type { Metadata } from "next";
import Link from "@/components/PortalLink";
import { notFound } from "next/navigation";
import { ArrowDown, ArrowLeft, ArrowUp, Bot, Copy, Eye, ListChecks, Pencil, Plus, Settings2, Target, Trash2 } from "lucide-react";
import { requireUser } from "@/lib/auth/guard";
import { getQuestionnaire } from "@/lib/intel-admin/questionnaires";
import { FIELD_TYPE_LABEL } from "@/lib/intel/types";
import { MANAGERS } from "@/lib/roles";
import { Badge, Card, CardHeader, Empty, PageTitle } from "../../../_components/ui";
import { IntelTabs } from "../../_ui";
import { deleteFieldAction, deleteQuestionnaireAction, duplicateAction, moveFieldAction } from "../actions";
import { FieldEditor } from "./FieldEditor";
import { AgentsForm, DetailsForm } from "./Forms";
import { ScoringEditor } from "./ScoringEditor";

export const metadata: Metadata = { title: "Question builder" };

const OP_TEXT: Record<string, string> = { equals: "is", not_equals: "is not", contains: "contains", gt: "is more than", lt: "is less than", answered: "is answered" };

export default async function BuilderPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ created?: string }> }) {
  const user = await requireUser(MANAGERS);
  const { id } = await params;
  const { created } = await searchParams;
  const q = await getQuestionnaire(user.db, id);
  if (!q) notFound();
  const agents = await user.db.agent.findMany({ orderBy: [{ isDefault: "desc" }, { id: "asc" }], select: { id: true, name: true, questionnaireId: true, questionnaire: { select: { name: true } } } });
  const labelOf = (key: string) => q.fields.find((f) => f.key === key)?.label ?? key;

  return (
    <>
      <Link href="/app/intelligence/questionnaires" className="mb-4 inline-flex items-center gap-1.5 text-sm font-semibold text-primary"><ArrowLeft size={15} /> All questionnaires</Link>
      <PageTitle eyebrow={q.isTemplate ? "Saved template" : "Questionnaire"} title={q.name} sub={q.description ?? "Questions your agents ask and record on every call."}>
        {q.active ? <Badge tone="green" dot>Active</Badge> : <Badge tone="grey">Paused</Badge>}
        <form action={duplicateAction}><input type="hidden" name="id" value={q.id} /><button className="btn btn-ghost btn-sm"><Copy size={14} /> Duplicate</button></form>
        {!q.isTemplate && <form action={duplicateAction}><input type="hidden" name="id" value={q.id} /><input type="hidden" name="asTemplate" value="1" /><button className="btn btn-ghost btn-sm">Save as template</button></form>}
      </PageTitle>
      <IntelTabs current="questionnaires" canManage />
      {created && <p role="status" className="mb-5 rounded-xl bg-mint-50 px-4 py-3 text-sm text-primary-strong ring-1 ring-primary/15">Created. Adjust the questions, then assign it to an agent and press Connect on the Agents page.</p>}

      <div className="grid grid-cols-1 gap-5 xl:grid-cols-[minmax(0,1fr)_380px]">
        <div className="space-y-5">
          <Card flush>
            <div className="p-5 pb-0 sm:p-6 sm:pb-0"><CardHeader title="Questions" sub={`${q.fields.length} question${q.fields.length === 1 ? "" : "s"} · asked in this order`} icon={ListChecks} /></div>
            {q.fields.length ? (
              <ol className="divide-y divide-line">
                {q.fields.map((f, i) => (
                  <li key={f.id} className="px-5 py-4 sm:px-6">
                    <div className="flex items-start gap-3">
                      <span className="mt-0.5 grid h-7 w-7 shrink-0 place-items-center rounded-full bg-primary-soft text-xs font-bold text-primary-strong">{i + 1}</span>
                      <div className="min-w-0 flex-1">
                        <p className="font-semibold text-ink">{f.label} {f.required && <span className="text-failed" aria-label="required">*</span>}</p>
                        <p className="mt-0.5 text-sm text-ink-2">“{f.prompt}”</p>
                        <div className="mt-2 flex flex-wrap gap-1.5">
                          <Badge tone="sky">{FIELD_TYPE_LABEL[f.type]}</Badge>
                          <Badge tone="grey"><span className="font-mono">{f.key}</span></Badge>
                          {f.options.length > 0 && <Badge tone="grey">{f.options.length} options</Badge>}
                          {f.conditions.map((c, j) => <Badge key={j} tone="indigo">if {labelOf(c.dependsOnKey)} {OP_TEXT[c.operator]}{c.operator === "answered" ? "" : ` “${c.value}”`}</Badge>)}
                        </div>
                      </div>
                      <div className="flex shrink-0 items-center gap-1">
                        <form action={moveFieldAction}><input type="hidden" name="id" value={q.id} /><input type="hidden" name="fieldId" value={f.id} /><input type="hidden" name="dir" value="up" /><button className="btn btn-ghost btn-sm px-2" disabled={i === 0} aria-label={`Move “${f.label}” up`}><ArrowUp size={14} /></button></form>
                        <form action={moveFieldAction}><input type="hidden" name="id" value={q.id} /><input type="hidden" name="fieldId" value={f.id} /><input type="hidden" name="dir" value="down" /><button className="btn btn-ghost btn-sm px-2" disabled={i === q.fields.length - 1} aria-label={`Move “${f.label}” down`}><ArrowDown size={14} /></button></form>
                        <form action={deleteFieldAction}><input type="hidden" name="id" value={q.id} /><input type="hidden" name="fieldId" value={f.id} /><button className="btn btn-ghost btn-sm px-2 text-failed" aria-label={`Delete “${f.label}”`}><Trash2 size={14} /></button></form>
                      </div>
                    </div>
                    <details className="mt-3">
                      <summary className="inline-flex cursor-pointer items-center gap-1.5 text-sm font-semibold text-primary"><Pencil size={13} /> Edit</summary>
                      <div className="mt-3 rounded-xl border border-line bg-canvas p-4">
                        <FieldEditor questionnaireId={q.id} initial={f} earlier={q.fields.slice(0, i).map((x) => ({ key: x.key, label: x.label }))} />
                      </div>
                    </details>
                  </li>
                ))}
              </ol>
            ) : (
              <div className="p-5 sm:p-6"><Empty>No questions yet. Add the first one below.</Empty></div>
            )}
          </Card>

          <Card>
            <CardHeader title="Add a question" icon={Plus} />
            <FieldEditor questionnaireId={q.id} earlier={q.fields.map((x) => ({ key: x.key, label: x.label }))} submitLabel="Add question" />
          </Card>

          <Card>
            <CardHeader title="Lead scoring" sub="Points per answer, explained next to every score" icon={Target} />
            <ScoringEditor questionnaireId={q.id} initial={q.scoring} fields={q.fields.map((f) => ({ key: f.key, label: f.label }))} />
          </Card>
        </div>

        <div className="space-y-5">
          <Card>
            <CardHeader title="Agents" sub="These agents ask the questions" icon={Bot} />
            <AgentsForm id={q.id} agents={agents.map((a) => ({ id: a.id, name: a.name, checked: a.questionnaireId === q.id, other: a.questionnaireId && a.questionnaireId !== q.id ? a.questionnaire?.name ?? null : null }))} />
          </Card>
          <Card>
            <CardHeader title="Preview" sub="How the agent works through the questions" icon={Eye} />
            {q.fields.length ? (
              <ol className="space-y-2 text-sm">
                {q.fields.map((f, i) => (
                  <li key={f.id} className="rounded-lg bg-canvas px-3 py-2">
                    <span className="text-xs font-semibold text-muted">{i + 1}. {f.required ? "Required" : "Optional"}{f.conditions.length ? " · only if " + f.conditions.map((c) => `${labelOf(c.dependsOnKey)} ${OP_TEXT[c.operator]}${c.operator === "answered" ? "" : ` ${c.value}`}`).join(" and ") : ""}</span>
                    <span className="block text-ink">{f.prompt}</span>
                    {f.options.length > 0 && <span className="block text-xs text-muted">Options: {f.options.join(" / ")}</span>}
                  </li>
                ))}
              </ol>
            ) : <p className="text-sm text-muted">Add questions to see the flow.</p>}
            <p className="mt-3 text-xs text-muted">The agent never fills in an answer the customer did not give; unclear answers are marked “needs clarification”.</p>
          </Card>
          <Card>
            <CardHeader title="Details" icon={Settings2} />
            <DetailsForm id={q.id} name={q.name} description={q.description} active={q.active} />
            <form action={deleteQuestionnaireAction} className="mt-4 border-t border-line pt-4">
              <input type="hidden" name="id" value={q.id} />
              <button className="btn btn-danger btn-sm"><Trash2 size={14} /> Delete questionnaire</button>
              <p className="mt-2 text-xs text-muted">Answers already recorded keep their history; agents using it stop asking these questions.</p>
            </form>
          </Card>
        </div>
      </div>
    </>
  );
}
