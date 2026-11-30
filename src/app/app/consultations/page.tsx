import type { Metadata } from "next";
import Link from "@/components/PortalLink";
import { CalendarCheck, Download, FileSpreadsheet } from "lucide-react";
import { requireUser } from "@/lib/auth/guard";
import { CONSULTATION_STATUSES, CONSULTATION_STATUS_LABEL, isConsultationStatus } from "@/lib/consultation-logic";
import { listConsultations } from "@/lib/consultations";
import { formatPhone } from "@/lib/phone";
import { getSettings } from "@/lib/settings";
import { formatDateTime } from "@/lib/util";
import { ActionForm } from "../_components/ActionForm";
import { Badge, Card, Empty, PageTitle, Pager } from "../_components/ui";
import { setConsultationStatus } from "./actions";

export const metadata: Metadata = { title: "Consultations" };
export const dynamic = "force-dynamic";

type SP = Promise<{ status?: string; tests?: string; q?: string; page?: string }>;

/** Callers who said yes to a consultation: name, mobile and preferred time, saved live by the AI. */
export default async function ConsultationsPage({ searchParams }: { searchParams: SP }) {
  const user = await requireUser();
  const sp = await searchParams;
  const status = isConsultationStatus(sp.status) ? sp.status : null;
  const tests = sp.tests === "1";
  const q = (sp.q ?? "").slice(0, 80);
  const page = Math.max(1, Math.floor(Number(sp.page) || 1));
  const [s, d] = await Promise.all([getSettings(user.orgId), listConsultations(user.db, { status, tests, q }, page)]);
  const params = (extra: Record<string, string | number | null>) => {
    const u = new URLSearchParams();
    const all = { status, tests: tests ? "1" : null, q: q || null, ...extra };
    for (const [k, v] of Object.entries(all)) if (v !== null && v !== "" && v !== undefined) u.set(k, String(v));
    const str = u.toString();
    return str ? `?${str}` : "";
  };
  const canEdit = user.role !== "VIEWER";

  return (
    <>
      <PageTitle eyebrow="CRM" title="Consultations" sub="Callers who said yes to a consultation on a call. The AI saves their name and mobile number automatically and marks them Interested.">
        <a href={`/app/consultations/export.xlsx${params({})}`} className="btn btn-sm"><Download size={15} /> Download Excel</a>
        <Link href="/app/intelligence/integrations" className="btn btn-ghost btn-sm"><FileSpreadsheet size={15} /> Auto-fill a Google Sheet</Link>
      </PageTitle>

      <Card className="mb-4">
        <form className="flex flex-wrap items-end gap-3 text-sm" method="get">
          <label className="grid gap-1">
            <span className="text-xs font-semibold text-muted">Search</span>
            <input name="q" defaultValue={q} placeholder="Name, mobile or topic" className="input h-10 w-56" />
          </label>
          <label className="grid gap-1">
            <span className="text-xs font-semibold text-muted">Status</span>
            <select name="status" defaultValue={status ?? ""} className="input h-10">
              <option value="">All</option>
              {CONSULTATION_STATUSES.map((v) => <option key={v} value={v}>{CONSULTATION_STATUS_LABEL[v].label}</option>)}
            </select>
          </label>
          <label className="flex h-10 items-center gap-2">
            <input type="checkbox" name="tests" value="1" defaultChecked={tests} /> Include test calls
          </label>
          <button className="btn btn-sm h-10">Show</button>
        </form>
      </Card>

      <Card flush>
        {d.rows.length ? (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[860px] text-sm">
              <thead>
                <tr className="border-b border-line text-left text-xs text-muted">
                  <th className="px-4 py-3 font-semibold">When</th>
                  <th className="px-4 py-3 font-semibold">Name</th>
                  <th className="px-4 py-3 font-semibold">Mobile</th>
                  <th className="px-4 py-3 font-semibold">Preferred time</th>
                  <th className="px-4 py-3 font-semibold">Topic</th>
                  <th className="px-4 py-3 font-semibold">Status</th>
                  <th className="px-4 py-3 font-semibold">Call</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-line">
                {d.rows.map((c) => {
                  const st = isConsultationStatus(c.status) ? CONSULTATION_STATUS_LABEL[c.status] : { label: c.status, tone: "grey" as const };
                  return (
                    <tr key={c.id} className="align-top">
                      <td className="whitespace-nowrap px-4 py-3 text-muted">{formatDateTime(c.createdAt, s.timezone)}</td>
                      <td className="px-4 py-3 font-semibold">
                        {c.name} {c.isTest && <Badge tone="grey">Test</Badge>}
                        {c.email && <span className="block text-xs font-normal text-muted">{c.email}</span>}
                      </td>
                      <td className="whitespace-nowrap px-4 py-3"><a href={`tel:${c.phone}`} className="digits text-primary hover:underline">{formatPhone(c.phone)}</a></td>
                      <td className="px-4 py-3">{c.preferredLabel ?? <span className="text-muted">Team to fix</span>}</td>
                      <td className="max-w-[16rem] px-4 py-3">{c.topic ?? <span className="text-muted">—</span>}</td>
                      <td className="px-4 py-3">
                        <div className="mb-1.5"><Badge tone={st.tone} dot>{st.label}</Badge></div>
                        {canEdit && (
                          <ActionForm action={setConsultationStatus} submit="Update" pendingText="…" inline>
                            <input type="hidden" name="id" value={c.id} />
                            <select name="status" defaultValue={c.status} aria-label={`Status for ${c.name}`} className="input h-8 py-0 text-xs">
                              {CONSULTATION_STATUSES.map((v) => <option key={v} value={v}>{CONSULTATION_STATUS_LABEL[v].label}</option>)}
                            </select>
                          </ActionForm>
                        )}
                      </td>
                      <td className="whitespace-nowrap px-4 py-3">
                        {c.callId ? <Link href={`/app/calls/${c.callId}`} className="font-semibold text-primary hover:underline">Open call</Link> : <span className="text-muted">—</span>}
                        {c.agent?.name && <span className="block text-xs text-muted">{c.agent.name}</span>}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
            <Pager page={page} pages={d.pages} href={(p) => `/app/consultations${params({ page: p })}`} />
          </div>
        ) : (
          <div className="p-5">
            <Empty>
              <CalendarCheck className="mx-auto mb-2" size={22} />
              No consultations yet. When a caller says yes to a consultation, the AI saves their name and mobile number here
              {tests ? "" : " (test calls are hidden — tick “Include test calls” to see them)"}.
            </Empty>
          </div>
        )}
      </Card>
      <p className="mt-3 text-xs text-muted">{d.count.toLocaleString("en-IN")} consultation{d.count === 1 ? "" : "s"}. Only people in your workspace can see this list.</p>
    </>
  );
}
