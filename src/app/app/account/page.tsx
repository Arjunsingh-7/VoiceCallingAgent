import type { Metadata } from "next";
import { Building2, KeyRound, ShieldCheck } from "lucide-react";
import { requireUser } from "@/lib/auth/guard";
import { MIN_PASSWORD_LENGTH } from "@/lib/auth/password";
import { industryOf } from "@/lib/industries";
import { ROLE_LABELS } from "@/lib/roles";
import { getSettings } from "@/lib/settings";
import { formatDateTime } from "@/lib/util";
import { ActionForm } from "../_components/ActionForm";
import { changeOwnPassword } from "../actions";
import { Card, CardHeader, PageTitle } from "../_components/ui";

export const metadata: Metadata = { title: "My account" };

const LABEL: Record<string, string> = {
  login: "Signed in",
  "login.failed": "Wrong password",
  "user.password_changed": "Password changed",
  "password.reset": "Password reset by e-mail link",
  "user.password_set": "Password set by an admin",
  signup: "Workspace created",
};

export default async function AccountPage() {
  const user = await requireUser();
  const db = user.db;
  const { timezone } = await getSettings(user.orgId);
  const recent = await db.auditLog.findMany({ where: { userId: user.id, action: { in: Object.keys(LABEL) } }, orderBy: { at: "desc" }, take: 10 });
  return (
    <>
      <PageTitle eyebrow="Account" title="My account" sub={`${user.name} · ${user.email} · ${ROLE_LABELS[user.role]}`} />
      <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
        <Card>
          <CardHeader title="Change password" sub={`At least ${MIN_PASSWORD_LENGTH} characters. Other devices are signed out.`} icon={KeyRound} />
          <ActionForm action={changeOwnPassword} submit="Change password" resetOnOk>
            <div className="space-y-3">
              <input name="current" type="password" required autoComplete="current-password" placeholder="Current password" className="input" />
              <input name="next" type="password" required minLength={MIN_PASSWORD_LENGTH} autoComplete="new-password" placeholder="New password" className="input" />
              <input name="confirm" type="password" required minLength={MIN_PASSWORD_LENGTH} autoComplete="new-password" placeholder="Repeat new password" className="input" />
            </div>
          </ActionForm>
        </Card>
        <Card>
          <CardHeader title="Workspace" sub="Your team's private data space" icon={Building2} />
          <dl className="divide-y divide-line text-sm">
            <div className="flex justify-between gap-3 py-2"><dt className="text-muted">Company</dt><dd className="font-semibold">{user.orgName}</dd></div>
            <div className="flex justify-between gap-3 py-2"><dt className="text-muted">Industry agent</dt><dd className="font-semibold">{industryOf(user.industry).name}</dd></div>
            <div className="flex justify-between gap-3 py-2"><dt className="text-muted">Your role</dt><dd className="font-semibold">{ROLE_LABELS[user.role]}</dd></div>
          </dl>
          <p className="mt-3 text-xs text-muted">Only members of this workspace can see its contacts, calls, recordings and settings.</p>
        </Card>
        <Card className="lg:col-span-2">
          <CardHeader title="Recent sign-in activity" sub="If you see something you did not do, change your password" icon={ShieldCheck} />
          <ul className="divide-y divide-line text-sm">
            {recent.map((r) => (
              <li key={r.id} className="flex items-center justify-between py-2.5">
                <span className={r.action.endsWith(".failed") ? "font-semibold text-rose-700" : "text-ink"}>{LABEL[r.action] ?? r.action}</span>
                <span className="text-muted">{formatDateTime(r.at, timezone)}</span>
              </li>
            ))}
            {!recent.length && <li className="py-2.5 text-muted">No activity yet.</li>}
          </ul>
        </Card>
      </div>
    </>
  );
}
