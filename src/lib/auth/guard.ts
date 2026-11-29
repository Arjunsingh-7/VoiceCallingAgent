import "server-only";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { cache } from "react";
import { prisma } from "@/lib/db";
import type { RoleValue } from "@/lib/roles";
import { forOrg, type TenantDb } from "@/lib/tenant";
import { SESSION_COOKIE, verifySession } from "./session";

export type CurrentUser = { id: number; name: string; email: string; role: RoleValue; orgId: number; orgName: string; industry: string };

/**
 * Who is signed in, re-checked against the database on every request: the account must be active, belong
 * to the organization named in the token, and not have been signed out everywhere (sessionVersion).
 */
export const getUser = cache(async (): Promise<CurrentUser | null> => {
  const session = await verifySession((await cookies()).get(SESSION_COOKIE)?.value);
  if (!session) return null;
  const u = await prisma.user.findUnique({
    where: { id: Number(session.sub) },
    select: { id: true, name: true, email: true, role: true, active: true, sessionVersion: true, organizationId: true, organization: { select: { name: true, industry: true, active: true } } },
  });
  if (!u?.active || !u.organization.active || u.sessionVersion !== session.v || u.organizationId !== session.org) return null;
  return { id: u.id, name: u.name, email: u.email, role: u.role, orgId: u.organizationId, orgName: u.organization.name, industry: u.organization.industry };
});

/** Signed-in user (optionally with one of `roles`) and a database client limited to their organization. */
export async function requireUser(roles?: RoleValue[]): Promise<CurrentUser & { db: TenantDb }> {
  const u = await getUser();
  if (!u) redirect("/login");
  if (roles && !roles.includes(u.role)) redirect("/app?denied=1");
  return { ...u, db: forOrg(u.orgId) };
}
