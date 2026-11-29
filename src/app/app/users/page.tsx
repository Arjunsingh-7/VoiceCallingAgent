import type { Metadata } from "next";
import { UserPlus } from "lucide-react";
import { requireUser } from "@/lib/auth/guard";
import { MIN_PASSWORD_LENGTH } from "@/lib/auth/password";
import { ADMINS, ROLE_LABELS, ROLES } from "@/lib/roles";
import { getSettings } from "@/lib/settings";
import { formatDateTime } from "@/lib/util";
import { ActionForm } from "../_components/ActionForm";
import { Avatar, Badge, Card, CardHeader, PageTitle } from "../_components/ui";
import { createUser, setMemberPassword, setUserRole, toggleUser } from "../actions";

export const metadata: Metadata = { title: "Users" };

export default async function UsersPage() {
  const me = await requireUser(ADMINS);
  const db = me.db;
  const s = await getSettings(me.orgId);
  const users = await db.user.findMany({ orderBy: { createdAt: "asc" } });
  return (
    <>
      <PageTitle eyebrow="Admin" title="Users" sub={`Team members of ${me.orgName}. They only ever see this workspace's data.`} />
      <div className="grid grid-cols-1 gap-5 xl:grid-cols-[minmax(0,1fr)_360px]">
        <Card flush className="overflow-hidden">
          <ul className="divide-y divide-line">
            {users.map((u) => (
              <li key={u.id} className="flex flex-wrap items-center gap-3 px-5 py-3.5">
                <Avatar name={u.name} />
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-sm font-bold">{u.name}{u.id === me.id ? " (you)" : ""}</span>
                  <span className="block truncate text-xs text-muted">{u.email} · last sign-in {u.lastLoginAt ? formatDateTime(u.lastLoginAt, s.timezone) : "never"}</span>
                </span>
                {u.active ? <Badge tone="blue">active</Badge> : <Badge>off</Badge>}
                {u.id === me.id ? (
                  <Badge tone="violet">{ROLE_LABELS[u.role]}</Badge>
                ) : (
                  <span className="flex w-full flex-wrap items-center gap-2 sm:w-auto">
                    <form action={setUserRole} className="flex items-center gap-1.5">
                      <input type="hidden" name="id" value={u.id} />
                      <select name="role" defaultValue={u.role} className="input h-9 w-36 text-xs">{ROLES.map((r) => <option key={r} value={r}>{ROLE_LABELS[r]}</option>)}</select>
                      <button className="btn btn-ghost btn-sm">Set</button>
                    </form>
                    <form action={toggleUser}><input type="hidden" name="id" value={u.id} /><button className="btn btn-ghost btn-sm">{u.active ? "Deactivate" : "Activate"}</button></form>
                    <details className="relative">
                      <summary className="btn btn-ghost btn-sm cursor-pointer">Set password</summary>
                      <div className="glass-strong absolute right-0 z-10 mt-2 w-72 rounded-xl p-3">
                        <ActionForm action={setMemberPassword} inline submit="Save" pendingText="Saving…" className="flex flex-col gap-2">
                          <input type="hidden" name="id" value={u.id} />
                          <input name="password" type="password" required minLength={MIN_PASSWORD_LENGTH} autoComplete="new-password" placeholder={`New password (${MIN_PASSWORD_LENGTH}+)`} className="input h-10" />
                        </ActionForm>
                      </div>
                    </details>
                  </span>
                )}
              </li>
            ))}
          </ul>
        </Card>
        <Card>
          <CardHeader title="Add a user" icon={UserPlus} />
          <ActionForm action={createUser} submit="Create user" resetOnOk>
            <div className="space-y-2.5">
              <input name="name" placeholder="Full name" required className="input" />
              <input name="email" type="email" placeholder="Email" required className="input" />
              <input name="password" type="password" placeholder={`Temporary password (${MIN_PASSWORD_LENGTH}+ characters)`} required minLength={MIN_PASSWORD_LENGTH} autoComplete="new-password" className="input" />
              <select name="role" className="input" defaultValue="AGENT">{ROLES.map((r) => <option key={r} value={r}>{ROLE_LABELS[r]}</option>)}</select>
            </div>
          </ActionForm>
          <ul className="mt-5 space-y-1 text-xs text-muted">
            <li><b>Owner / Admin</b>: everything, including users and API keys.</li>
            <li><b>Manager</b>: settings, campaigns, knowledge.</li>
            <li><b>Agent</b>: contacts, calls, follow-ups.</li>
            <li><b>Viewer</b>: read only.</li>
          </ul>
        </Card>
      </div>
    </>
  );
}
