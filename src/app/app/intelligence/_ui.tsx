import Link from "@/components/PortalLink";
import { Lock } from "lucide-react";
import { ANSWER_STATUS_LABEL, LEAD_STATUS_LABEL, type AnswerStatus, type LeadStatus } from "@/lib/intel/types";
import { Badge, type Tone } from "../_components/ui";

/** Answer status colours: pending grey, extracted emerald, verified green, needs clarification amber, failed red. */
export const ANSWER_TONE: Record<AnswerStatus, Tone> = { pending: "grey", extracted: "emerald", verified: "green", needs_clarification: "amber", failed: "red" };
export const ANSWER_HEX: Record<AnswerStatus, string> = { pending: "var(--chart-grey)", extracted: "var(--chart-lime)", verified: "var(--chart-green)", needs_clarification: "var(--chart-amber)", failed: "var(--chart-red)" };

export const LEAD_TONE: Record<LeadStatus, Tone> = { hot: "orange", warm: "amber", cold: "sky", not_interested: "grey", callback_required: "indigo", qualified: "green", disqualified: "red" };
export const LEAD_HEX: Record<LeadStatus, string> = { hot: "var(--chart-orange)", warm: "var(--chart-amber)", cold: "var(--color-muted)", not_interested: "var(--chart-grey)", callback_required: "var(--chart-indigo)", qualified: "var(--chart-green)", disqualified: "var(--chart-red)" };

export function AnswerStatusBadge({ status }: { status: string }) {
  const s = (status in ANSWER_STATUS_LABEL ? status : "pending") as AnswerStatus;
  return <Badge tone={ANSWER_TONE[s]} dot>{ANSWER_STATUS_LABEL[s]}</Badge>;
}

export function LeadBadge({ status, score }: { status?: string | null; score?: number | null }) {
  if (!status || !(status in LEAD_STATUS_LABEL)) return <span className="text-xs text-muted">—</span>;
  const s = status as LeadStatus;
  return <Badge tone={LEAD_TONE[s]} dot>{LEAD_STATUS_LABEL[s]}{score !== null && score !== undefined ? ` · ${score}` : ""}</Badge>;
}

/** Shown instead of a feature when the trial / plan does not allow it. */
export function PlanGate({ message }: { message: string }) {
  return (
    <div role="alert" className="mb-5 flex flex-wrap items-center gap-3 rounded-xl border border-warning/30 bg-warning/10 px-4 py-3 text-sm text-warning">
      <Lock size={16} className="shrink-0" />
      <span className="min-w-0 flex-1">{message}</span>
      <Link href="/app/billing" className="btn btn-sm">See plans</Link>
    </div>
  );
}

/** Tabs across the Intelligence pages. */
export function IntelTabs({ current, canManage }: { current: "overview" | "conversations" | "questionnaires" | "exports" | "integrations"; canManage: boolean }) {
  const tabs = [
    { key: "overview", href: "/app/intelligence", label: "Overview" },
    { key: "conversations", href: "/app/intelligence/conversations", label: "Extracted data" },
    ...(canManage ? [{ key: "questionnaires", href: "/app/intelligence/questionnaires", label: "Question builder" }] : []),
    { key: "exports", href: "/app/intelligence/exports", label: "Exports" },
    ...(canManage ? [{ key: "integrations", href: "/app/intelligence/integrations", label: "Integrations" }] : []),
  ];
  return (
    <nav aria-label="Conversation Intelligence" className="scroll-thin -mx-1 mb-5 flex gap-1 overflow-x-auto px-1 pb-1">
      {tabs.map((t) => (
        <Link
          key={t.key}
          href={t.href}
          aria-current={current === t.key ? "page" : undefined}
          className={`whitespace-nowrap rounded-lg px-3.5 py-2 text-sm font-semibold transition-colors ${current === t.key ? "bg-active text-primary-strong" : "text-ink-2 hover:bg-subtle"}`}
        >
          {t.label}
        </Link>
      ))}
    </nav>
  );
}

export const pct = (n: number | null | undefined) => (n === null || n === undefined ? "—" : `${n}%`);
