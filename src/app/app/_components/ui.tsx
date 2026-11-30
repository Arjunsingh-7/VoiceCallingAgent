import type { LucideIcon } from "lucide-react";
import { cn } from "@/lib/util";

export function Card({ className, flush = false, children }: { className?: string; flush?: boolean; children: React.ReactNode }) {
  return <div className={cn("glass rounded-xl", !flush && "p-4 sm:p-5", className)}>{children}</div>;
}

export function CardHeader({ title, sub, icon: Icon, children }: { title: string; sub?: string; icon?: LucideIcon; children?: React.ReactNode }) {
  return (
    <div className="mb-4 flex items-start justify-between gap-3">
      <div className="flex min-w-0 items-center gap-3">
        {Icon && (
          <span className="grid h-9 w-9 shrink-0 place-items-center rounded-lg bg-subtle text-primary ring-1 ring-line">
            <Icon size={17} strokeWidth={2} />
          </span>
        )}
        <div className="min-w-0">
          <h2 className="text-base font-semibold text-ink">{title}</h2>
          {sub && <p className="text-xs text-muted">{sub}</p>}
        </div>
      </div>
      {children}
    </div>
  );
}

export function PageTitle({ title, sub, eyebrow, children }: { title: string; sub?: string; eyebrow?: string; children?: React.ReactNode }) {
  return (
    <div className="mb-6 flex flex-wrap items-end justify-between gap-4 sm:mb-7">
      <div className="min-w-0">
        {eyebrow && <p className="eyebrow mb-1.5 text-muted">{eyebrow}</p>}
        <h1 className="text-[1.6rem] font-semibold leading-tight tracking-[-0.025em] text-ink sm:text-[1.85rem]">{title}</h1>
        {sub && <p className="mt-1.5 max-w-2xl text-sm leading-relaxed text-muted">{sub}</p>}
      </div>
      {children && <div className="flex flex-wrap items-center gap-2">{children}</div>}
    </div>
  );
}

/** Badge colours. Call states follow the MultiVoice design list (connected, ringing, in progress, completed,
 * failed, missed, transferred; inbound emerald, outbound blue). */
/** Badge colours from the status tokens (call states: connected, ringing, in progress, completed, failed,
 * missed, transferred; inbound sky, outbound lime). Translucent fills work on the dark portal canvas. */
const TONES = {
  green: "bg-connected/12 text-connected ring-connected/25",
  emerald: "bg-primary/12 text-primary ring-primary/25",
  amber: "bg-warning/12 text-warning ring-warning/25",
  red: "bg-failed/12 text-failed ring-failed/25",
  orange: "bg-missed/12 text-missed ring-missed/25",
  indigo: "bg-transferred/12 text-transferred ring-transferred/25",
  blue: "bg-inbound/12 text-inbound ring-inbound/25",
  sky: "bg-subtle text-ink-2 ring-line",
  violet: "bg-violet-700/12 text-violet-700 ring-violet-700/25",
  grey: "bg-subtle text-muted ring-line",
} as const;
const DOTS = {
  green: "bg-connected", emerald: "bg-primary", amber: "bg-warning", red: "bg-failed", orange: "bg-missed", indigo: "bg-transferred",
  blue: "bg-inbound", sky: "bg-muted", violet: "bg-violet-700", grey: "bg-muted",
} as const;
export type Tone = keyof typeof TONES;

export function Badge({ tone = "grey", dot = false, children }: { tone?: Tone; dot?: boolean; children: React.ReactNode }) {
  return (
    <span className={cn("inline-flex items-center gap-1.5 whitespace-nowrap rounded-full px-2.5 py-1 text-xs font-bold ring-1 ring-inset", TONES[tone])}>
      {dot && <span className={cn("h-1.5 w-1.5 rounded-full", DOTS[tone])} />}
      {children}
    </span>
  );
}

export const OUTCOME: Record<string, { label: string; tone: Tone }> = {
  APPOINTMENT_BOOKED: { label: "Appointment", tone: "green" },
  CALLBACK: { label: "Callback", tone: "violet" },
  INTERESTED: { label: "Interested", tone: "emerald" },
  NOT_INTERESTED: { label: "Not interested", tone: "grey" },
  FOLLOW_UP: { label: "Follow-up", tone: "amber" },
  TRANSFERRED: { label: "Transferred", tone: "indigo" },
  DNC: { label: "Do not call", tone: "red" },
  COMPLETED: { label: "Completed", tone: "grey" },
  NO_ANSWER: { label: "Missed", tone: "orange" },
  BUSY: { label: "Busy", tone: "amber" },
  VOICEMAIL: { label: "Voicemail", tone: "grey" },
  FAILED: { label: "Failed", tone: "red" },
};

export const CONTACT_STATUS: Record<string, { label: string; tone: Tone }> = {
  NEW: { label: "New", tone: "sky" },
  CONTACTED: { label: "Contacted", tone: "emerald" },
  INTERESTED: { label: "Interested", tone: "violet" },
  APPOINTMENT: { label: "Appointment", tone: "green" },
  WON: { label: "Won", tone: "green" },
  LOST: { label: "Lost", tone: "grey" },
  DNC: { label: "Do not call", tone: "red" },
};

export const DIRECTION: Record<string, string> = { INBOUND: "Inbound", OUTBOUND: "Outbound", WEB: "Browser test" };
/** Inbound emerald, outbound blue (design list). */
/** Inbound sky, outbound lime (design system). */
export const DIRECTION_TONE: Record<string, Tone> = { INBOUND: "blue", OUTBOUND: "emerald", WEB: "grey" };

/** A live call's state: ringing (amber), in progress (emerald), connected (green). */
export function LiveStatusBadge({ status }: { status?: string | null }) {
  if (status === "ringing" || status === "queued") return <Badge tone="amber" dot>{status === "queued" ? "Queued" : "Ringing"}</Badge>;
  if (status === "in-progress") return <Badge tone="emerald" dot>In progress</Badge>;
  if (status === "forwarding") return <Badge tone="indigo" dot>Transferring</Badge>;
  return <Badge tone="green" dot>Connected</Badge>;
}

export function OutcomeBadge({ outcome, status }: { outcome?: string | null; status?: string }) {
  if (!outcome) return <LiveStatusBadge status={status} />;
  const o = OUTCOME[outcome] ?? { label: outcome, tone: "grey" as Tone };
  return <Badge tone={o.tone} dot>{o.label}</Badge>;
}

export function StatusBadge({ status }: { status: string }) {
  const s = CONTACT_STATUS[status] ?? { label: status, tone: "grey" as Tone };
  return <Badge tone={s.tone} dot>{s.label}</Badge>;
}

export function Stat({ label, value, hint, icon: Icon, alert = false }: { label: string; value: React.ReactNode; hint?: string; icon?: LucideIcon; alert?: boolean }) {
  return (
    <Card className={cn("card-hover p-4 sm:p-5", alert && "ring-2 ring-red-300")}>
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="text-[0.8rem] font-medium text-muted">{label}</p>
          <p className={cn("digits mt-2 text-[1.75rem] leading-none sm:text-[2.1rem]", alert && "text-failed")}>{value}</p>
          {hint && <p className="mt-2 text-[0.8rem] text-muted">{hint}</p>}
        </div>
        {Icon && (
          <span className="hidden h-9 w-9 shrink-0 place-items-center rounded-lg bg-subtle text-muted ring-1 ring-line sm:grid">
            <Icon size={17} strokeWidth={2} />
          </span>
        )}
      </div>
    </Card>
  );
}

export function Empty({ children }: { children: React.ReactNode }) {
  return <p className="soft rounded-xl px-4 py-10 text-center text-sm font-medium text-muted">{children}</p>;
}

export function Avatar({ name }: { name?: string | null }) {
  const words = (name ?? "").trim().split(/\s+/).filter((p) => /^\p{L}/u.test(p));
  const initials = words.map((p) => p[0]).join("").slice(0, 2).toUpperCase() || (name?.replace(/\D/g, "").slice(-2) ?? "") || "?";
  return <span className="grid h-9 w-9 shrink-0 place-items-center rounded-full bg-subtle text-[0.75rem] font-bold text-ink-2 ring-1 ring-line">{initials}</span>;
}

/** Previous / next links for long lists. */
export function Pager({ page, pages, href }: { page: number; pages: number; href: (p: number) => string }) {
  if (pages <= 1) return null;
  return (
    <nav aria-label="Pages" className="flex items-center justify-between gap-3 px-4 py-3 text-sm">
      {page > 1 ? <a className="btn btn-ghost btn-sm" href={href(page - 1)}>← Previous</a> : <span />}
      <span className="text-muted">Page {page} of {pages}</span>
      {page < pages ? <a className="btn btn-ghost btn-sm" href={href(page + 1)}>Next →</a> : <span />}
    </nav>
  );
}
