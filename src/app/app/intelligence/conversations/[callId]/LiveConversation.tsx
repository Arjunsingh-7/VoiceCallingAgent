"use client";

import { useFormAction as useActionState } from "@/lib/use-form-action";

import { useEffect, useMemo, useRef, useState } from "react";
import { AlertTriangle, BadgeCheck, CircleCheck, History, MessageSquareText, Sparkles, Target } from "lucide-react";
import { ANSWER_STATUSES, ANSWER_STATUS_LABEL, LEAD_STATUS_LABEL, type AnswerStatus, type LeadStatus } from "@/lib/intel/types";
import { cn } from "@/lib/util";
import { editAnswerAction, verifyAllAction, verifyAnswerAction } from "../actions";

type When = string | Date;
type Answer = { id: string; fieldKey: string; originalText: string; display: string; confidence: number; status: string; source: string; evidence: string | null; note: string | null; createdAt: When; supersededAt?: When | null; verifiedAt?: When | null };
type Field = { id: string; key: string; label: string; prompt: string; type: string; required: boolean; deletedAt: When | null };
type Analysis = {
  status: string; summary: string | null; intent: string | null; interestLevel: string | null; leadStatus: string | null; leadScore: number | null;
  scoreReasons: unknown; objections: unknown; followUpRequired: boolean; appointmentRequired: boolean; nextAction: string | null; source: string | null; error: string | null;
} | null;
export type ConversationData = {
  call: { id: number; status: string; endedAt: When | null; startedAt: When; durationSec: number | null; summary: string | null; contact: { name: string | null; phone: string } | null; agent: { name: string; agentName: string } | null; recordingPath: string | null };
  live: boolean;
  questionnaire: { id: string; name: string } | null;
  fields: Field[];
  answers: Answer[];
  history: Answer[];
  progress: { answered: number; total: number };
  analysis: Analysis;
  transcript: { seq: number; role: string; text: string; at: When }[];
  liveEvents: { id: string; type: string; payload: unknown; at: When }[];
};

const STATUS_STYLE: Record<AnswerStatus, string> = {
  pending: "bg-subtle text-muted",
  extracted: "bg-mint-50 text-primary-strong",
  verified: "bg-connected/12 text-connected",
  needs_clarification: "bg-warning/12 text-warning",
  failed: "bg-failed/12 text-failed",
};
const asStatus = (s: string): AnswerStatus => ((ANSWER_STATUSES as readonly string[]).includes(s) ? (s as AnswerStatus) : "pending");
const time = (d: When, tz: string) => new Intl.DateTimeFormat("en-IN", { hour: "2-digit", minute: "2-digit", second: "2-digit", timeZone: tz }).format(new Date(d));
const list = (v: unknown): string[] => (Array.isArray(v) ? v.map((x) => (typeof x === "string" ? x : typeof x === "object" && x ? String((x as { text?: string; reason?: string }).text ?? (x as { reason?: string }).reason ?? JSON.stringify(x)) : String(x))) : []);
const reasons = (v: unknown): { points: number; reason: string }[] => (Array.isArray(v) ? v.filter((x): x is { points: number; reason: string } => typeof x === "object" && x !== null && "reason" in x).map((x) => ({ points: Number(x.points) || 0, reason: String(x.reason) })) : []);

/** Live transcript lines from events (during the call) or the saved transcript (after it). */
function linesOf(d: ConversationData) {
  if (d.transcript.length) return d.transcript.map((m) => ({ key: `m${m.seq}`, role: m.role, text: m.text, at: m.at }));
  return d.liveEvents
    .filter((e) => e.type === "transcript")
    .map((e) => {
      const p = (e.payload ?? {}) as { role?: string; text?: string; transcript?: string };
      return { key: e.id, role: p.role === "user" || p.role === "customer" ? "user" : "assistant", text: String(p.text ?? p.transcript ?? ""), at: e.at };
    })
    .filter((l) => l.text);
}

export function LiveConversation({ initial, timezone, canEdit }: { initial: ConversationData; timezone: string; canEdit: boolean }) {
  const [data, setData] = useState(initial);
  const [error, setError] = useState("");
  const endedAt = useRef<number | null>(initial.live ? null : Date.now());
  useEffect(() => setData(initial), [initial]);

  // Poll every 2 s while the call is live, and briefly after it ends until the analysis arrives.
  const analysing = !data.live && (!data.analysis || data.analysis.status === "live" || data.analysis.status === "analyzing");
  useEffect(() => {
    if (!data.live && !analysing) return;
    if (!data.live && endedAt.current === null) endedAt.current = Date.now();
    if (!data.live && endedAt.current && Date.now() - endedAt.current > 90_000) return;
    const t = window.setTimeout(async () => {
      if (document.visibilityState !== "visible") return setData((x) => ({ ...x }));
      try {
        const res = await fetch(`/api/v1/conversations/${data.call.id}?history=1`, { cache: "no-store" });
        if (!res.ok) throw new Error(((await res.json().catch(() => null)) as { error?: { message?: string } } | null)?.error?.message ?? `HTTP ${res.status}`);
        setData(((await res.json()) as { data: ConversationData }).data);
        setError("");
      } catch (e) {
        setError(e instanceof Error ? e.message : "Live updates paused.");
        setData((x) => ({ ...x }));
      }
    }, 2000);
    return () => window.clearTimeout(t);
  }, [data, analysing]);

  const lines = linesOf(data);
  const byKey = useMemo(() => new Map(data.answers.map((a) => [a.fieldKey, a])), [data.answers]);
  const evidence = useMemo(() => new Set(data.answers.flatMap((a) => [a.evidence, a.originalText]).filter(Boolean).map((t) => t!.trim().toLowerCase())), [data.answers]);
  const prompts = data.fields.map((f) => f.prompt.toLowerCase().slice(0, 24));
  const box = useRef<HTMLOListElement>(null);
  useEffect(() => {
    if (data.live) box.current?.scrollTo({ top: box.current.scrollHeight });
  }, [lines.length, data.live]);
  const pctDone = data.progress.total ? Math.round((data.progress.answered / data.progress.total) * 100) : null;
  const a = data.analysis;
  const lead = a?.leadStatus && a.leadStatus in LEAD_STATUS_LABEL ? LEAD_STATUS_LABEL[a.leadStatus as LeadStatus] : null;
  const activeFields = data.fields.filter((f) => !f.deletedAt || byKey.has(f.key));

  return (
    <div className="space-y-5">
      {/* Progress */}
      <div className="glass rounded-xl p-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            {data.live ? <span className="inline-flex items-center gap-1.5 rounded-full bg-primary/12 px-2.5 py-1 text-xs font-bold text-primary"><span className="h-2 w-2 animate-pulse rounded-full bg-primary" /> Live · updating every 2 s</span> : <span className="rounded-full bg-subtle px-2.5 py-1 text-xs font-bold text-ink-2">Call ended</span>}
            {analysing && <span className="text-xs font-semibold text-muted">Analysing the call…</span>}
            {error && <span role="status" className="text-xs font-semibold text-ringing">{error}</span>}
          </div>
          {canEdit && !data.live && data.answers.some((x) => x.status === "extracted") && (
            <form action={verifyAllAction}><input type="hidden" name="callId" value={data.call.id} /><button className="btn btn-sm"><BadgeCheck size={14} /> Verify all</button></form>
          )}
        </div>
        {data.questionnaire ? (
          <div className="mt-4">
            <div className="flex items-center justify-between text-sm"><span className="font-semibold text-ink">{data.questionnaire.name}</span><span className="text-muted">{data.progress.answered} of {data.progress.total} required answered</span></div>
            <div className="mt-2 h-2.5 rounded-full bg-subtle" role="progressbar" aria-valuemin={0} aria-valuemax={100} aria-valuenow={pctDone ?? 0} aria-label="Required questions answered">
              <div className="h-2.5 rounded-full bg-primary transition-all" style={{ width: `${pctDone ?? 0}%` }} />
            </div>
          </div>
        ) : <p className="mt-3 text-sm text-muted">This call&apos;s agent had no questionnaire, so no answers were extracted.</p>}
      </div>

      <div className="grid grid-cols-1 gap-5 xl:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
        {/* Questions & answers */}
        <div className="glass rounded-xl p-5">
          <h2 className="flex items-center gap-2 text-base font-semibold"><Target size={17} className="text-primary" /> Questions &amp; answers</h2>
          {activeFields.length ? (
            <ul className="mt-4 space-y-3">
              {activeFields.map((f) => {
                const ans = byKey.get(f.key);
                const st = ans ? asStatus(ans.status) : "pending";
                const missing = f.required && (!ans || st === "failed" || st === "needs_clarification");
                const past = data.history.filter((h) => h.fieldKey === f.key);
                return (
                  <li key={f.id} className={cn("rounded-xl border p-3.5", missing && !data.live ? "border-warning/40 bg-warning/8" : "border-line bg-card")}>
                    <div className="flex flex-wrap items-start justify-between gap-2">
                      <div className="min-w-0">
                        <p className="text-sm font-semibold text-ink">{f.label}{f.required && <span className="text-failed" aria-label="required"> *</span>}</p>
                        <p className="text-xs text-muted">Q: {f.prompt}</p>
                      </div>
                      <span className={cn("whitespace-nowrap rounded-full px-2 py-0.5 text-xs font-bold", STATUS_STYLE[st])}>{ans ? ANSWER_STATUS_LABEL[st] : "Not answered"}</span>
                    </div>
                    {ans ? (
                      <div className="mt-2.5 space-y-1.5 text-sm">
                        <p><span className="text-xs font-semibold text-muted">Customer said:</span> <span className="text-ink-2">“{ans.originalText}”</span></p>
                        <p><span className="text-xs font-semibold text-muted">Recorded as:</span> <span className="font-semibold text-ink">{ans.display}</span></p>
                        <div className="flex items-center gap-2">
                          <span className="text-xs font-semibold text-muted">Confidence</span>
                          <span className="h-1.5 w-24 rounded-full bg-subtle"><span className="block h-1.5 rounded-full bg-primary" style={{ width: `${Math.round(Math.max(0, Math.min(1, ans.confidence)) * 100)}%` }} /></span>
                          <span className="text-xs text-muted">{Math.round(ans.confidence * 100)}% · {ans.source.replace("_", " ")}</span>
                        </div>
                        {ans.evidence && ans.evidence !== ans.originalText && <p className="text-xs text-muted">Evidence: “{ans.evidence}”</p>}
                        {ans.note && <p className="text-xs text-muted">Note: {ans.note}</p>}
                        {canEdit && !data.live && <AnswerControls answer={ans} callId={data.call.id} />}
                        {past.length > 0 && (
                          <details className="text-xs">
                            <summary className="inline-flex cursor-pointer items-center gap-1 font-semibold text-primary"><History size={12} /> {past.length} earlier version{past.length === 1 ? "" : "s"}</summary>
                            <ul className="mt-1.5 space-y-1 text-muted">
                              {past.map((h) => <li key={h.id}>{time(h.createdAt, timezone)} · {ANSWER_STATUS_LABEL[asStatus(h.status)]} · “{h.display}” ({h.source.replace("_", " ")})</li>)}
                            </ul>
                          </details>
                        )}
                      </div>
                    ) : (
                      <p className="mt-2 text-xs text-muted">{data.live ? "Waiting for the customer’s answer…" : missing ? "Required but not answered — follow up with the customer." : "Not answered."}</p>
                    )}
                  </li>
                );
              })}
            </ul>
          ) : <p className="mt-3 text-sm text-muted">No questions for this call.</p>}
        </div>

        {/* Transcript */}
        <div className="glass flex min-h-[420px] flex-col rounded-xl">
          <h2 className="flex items-center gap-2 border-b border-line px-5 py-3.5 text-base font-semibold"><MessageSquareText size={17} className="text-primary" /> {data.live ? "Live transcript" : "Transcript"}</h2>
          <ol ref={box} className="scroll-thin max-h-[640px] flex-1 space-y-2.5 overflow-y-auto bg-canvas p-4" aria-live={data.live ? "polite" : "off"}>
            {lines.length ? lines.map((l) => {
              const isUser = l.role === "user";
              const isQuestion = !isUser && (/[?？]\s*$/.test(l.text) || prompts.some((p) => p && l.text.toLowerCase().includes(p)));
              const isAnswer = isUser && evidence.has(l.text.trim().toLowerCase());
              return (
                <li key={l.key} className={cn("flex flex-col", isUser ? "items-end" : "items-start")}>
                  <span className={cn("max-w-[88%] rounded-xl px-3.5 py-2 text-sm", isUser ? "bg-primary/12 text-ink ring-1 ring-primary/25" : "bg-card text-ink ring-1 ring-line", isAnswer && "ring-2 ring-accent", isQuestion && "ring-1 ring-primary/40")}>{l.text}</span>
                  <span className="mt-0.5 text-[0.7rem] text-muted">{isUser ? "Customer" : "Agent"}{isQuestion ? " · question" : ""}{isAnswer ? " · answer captured" : ""} · {time(l.at, timezone)}</span>
                </li>
              );
            }) : <li className="py-10 text-center text-sm text-muted">{data.live ? "Waiting for the conversation to start…" : "No transcript was saved for this call."}</li>}
          </ol>
        </div>
      </div>

      {/* Post-call intelligence */}
      {!data.live && (
        <div className="glass rounded-xl p-5">
          <h2 className="flex items-center gap-2 text-base font-semibold"><Sparkles size={17} className="text-primary" /> Post-call intelligence</h2>
          {a && a.status === "analyzed" ? (
            <div className="mt-4 grid grid-cols-1 gap-4 lg:grid-cols-[minmax(0,1.2fr)_minmax(0,1fr)]">
              <div className="space-y-3">
                <div className="rounded-xl bg-mint-50 p-4 text-sm leading-relaxed text-ink-2"><p className="mb-1 text-xs font-bold uppercase tracking-wide text-primary-strong">Summary</p>{a.summary ?? data.call.summary ?? "No summary."}</div>
                <dl className="grid grid-cols-1 gap-2 text-sm sm:grid-cols-2">
                  <div className="rounded-lg bg-canvas p-3"><dt className="text-xs font-semibold text-muted">Intent</dt><dd className="mt-0.5 text-ink">{a.intent ?? "—"}</dd></div>
                  <div className="rounded-lg bg-canvas p-3"><dt className="text-xs font-semibold text-muted">Interest</dt><dd className="mt-0.5 capitalize text-ink">{a.interestLevel ?? "—"}</dd></div>
                  <div className="rounded-lg bg-canvas p-3"><dt className="text-xs font-semibold text-muted">Follow-up needed</dt><dd className="mt-0.5 text-ink">{a.followUpRequired ? "Yes" : "No"}</dd></div>
                  <div className="rounded-lg bg-canvas p-3"><dt className="text-xs font-semibold text-muted">Appointment needed</dt><dd className="mt-0.5 text-ink">{a.appointmentRequired ? "Yes" : "No"}</dd></div>
                </dl>
                {list(a.objections).length > 0 && <div><p className="text-xs font-semibold text-muted">Objections</p><ul className="mt-1 list-disc space-y-0.5 pl-5 text-sm text-ink-2">{list(a.objections).map((o, i) => <li key={i}>{o}</li>)}</ul></div>}
                {a.nextAction && <p className="text-sm"><span className="font-semibold text-ink">Suggested next action:</span> <span className="text-ink-2">{a.nextAction}</span></p>}
              </div>
              <div className="rounded-xl border border-line p-4">
                <p className="text-xs font-semibold text-muted">Lead</p>
                <p className="mt-1 flex items-baseline gap-3"><span className="text-xl font-bold text-ink">{lead ?? "—"}</span>{a.leadScore !== null && <span className="digits text-3xl text-primary">{a.leadScore}</span>}</p>
                <p className="mt-3 text-xs font-semibold text-muted">Why this score</p>
                {reasons(a.scoreReasons).length ? (
                  <ul className="mt-1.5 space-y-1.5 text-sm">
                    {reasons(a.scoreReasons).map((r, i) => <li key={i} className="flex items-start gap-2"><span className={cn("mt-0.5 min-w-[2.5rem] rounded px-1.5 text-center text-xs font-bold", r.points >= 0 ? "bg-mint-50 text-primary-strong" : "bg-failed/12 text-failed")}>{r.points >= 0 ? `+${r.points}` : r.points}</span><span className="text-ink-2">{r.reason}</span></li>)}
                  </ul>
                ) : <p className="mt-1 text-sm text-muted">No scoring rules matched.</p>}
                <p className="mt-3 text-[0.7rem] text-muted">Analysis: {a.source ?? "rules"}</p>
              </div>
            </div>
          ) : a?.status === "failed" ? (
            <p className="mt-3 flex items-center gap-2 text-sm text-failed"><AlertTriangle size={15} /> Analysis failed{a.error ? `: ${a.error}` : ""}. The answers above are still saved.</p>
          ) : (
            <p className="mt-3 text-sm text-muted">The analysis appears here a few seconds after the call ends.</p>
          )}
        </div>
      )}
    </div>
  );
}

function AnswerControls({ answer, callId }: { answer: Answer; callId: number }) {
  const [state, action, pending] = useActionState(editAnswerAction, undefined);
  const st = asStatus(answer.status);
  return (
    <div className="flex flex-wrap items-start gap-2 pt-1">
      {st !== "verified" && (
        <form action={verifyAnswerAction}><input type="hidden" name="answerId" value={answer.id} /><input type="hidden" name="callId" value={callId} /><button className="btn btn-sm"><BadgeCheck size={13} /> Verify</button></form>
      )}
      <details className="min-w-0 flex-1">
        <summary className="btn btn-ghost btn-sm inline-flex cursor-pointer">Correct</summary>
        <form action={action} className="mt-2 grid grid-cols-1 gap-2 rounded-lg border border-line bg-canvas p-3 sm:grid-cols-2">
          <input type="hidden" name="answerId" value={answer.id} />
          <input type="hidden" name="callId" value={callId} />
          <label className="block sm:col-span-2"><span className="text-xs font-semibold text-muted">Correct value</span><input name="value" defaultValue={answer.display} maxLength={2000} className="input mt-1" /></label>
          <label className="block"><span className="text-xs font-semibold text-muted">Status</span>
            <select name="status" defaultValue="verified" className="input mt-1">{ANSWER_STATUSES.map((s) => <option key={s} value={s}>{ANSWER_STATUS_LABEL[s]}</option>)}</select>
          </label>
          <label className="block"><span className="text-xs font-semibold text-muted">Note</span><input name="note" maxLength={300} placeholder="Why it changed" className="input mt-1" /></label>
          <div className="flex flex-wrap items-center gap-2 sm:col-span-2">
            <button className="btn btn-sm" disabled={pending}>{pending ? "Saving…" : "Save correction"}</button>
            {state?.ok && <span role="status" className="inline-flex items-center gap-1 text-xs font-semibold text-primary-strong"><CircleCheck size={13} /> {state.ok}</span>}
            {state?.error && <span role="alert" className="text-xs font-semibold text-failed">{state.error}</span>}
          </div>
        </form>
      </details>
    </div>
  );
}
