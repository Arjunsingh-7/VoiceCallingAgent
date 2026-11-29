import "server-only";
import { getUser } from "../auth/guard";
import { requireEntitlement } from "../billing/entitlement";
import { prisma } from "../db";
import { hit } from "../rate-limit";
import type { RoleValue } from "../roles";
import { forOrg, type TenantDb } from "../tenant";
import { ApiError } from "./errors";
import { hashToken, isWriteMethod, parseBearer, sameOrigin, scopeAllows } from "./token";

export type ApiContext = {
  orgId: number;
  db: TenantDb;
  userId: number | null;
  role: RoleValue;
  via: "session" | "token";
};

/** API tokens act with Manager rights (never Owner/Admin: they cannot manage users, billing or tokens). */
const TOKEN_ROLE: RoleValue = "MANAGER";

/**
 * Authenticate a REST request: a signed-in session (changes must be same-origin) or a workspace API token
 * (`Authorization: Bearer mv_…`). Checks the role, the plan (expired workspaces get 402) and a rate limit.
 */
export async function apiAuth(
  req: Request,
  opts: { roles?: RoleValue[]; feature?: "integrations" | "intelligence" } = {},
): Promise<ApiContext> {
  const write = isWriteMethod(req.method);
  const bearer = parseBearer(req.headers.get("authorization"));
  let ctx: ApiContext;

  if (bearer) {
    const t = await prisma.apiToken.findUnique({ where: { tokenHash: hashToken(bearer) }, select: { id: true, organizationId: true, scopes: true, revokedAt: true, lastUsedAt: true, organization: { select: { active: true } } } });
    if (!t || t.revokedAt || !t.organization.active) throw new ApiError(401, "unauthorized", "Invalid or revoked API token.");
    if (!scopeAllows(t.scopes, write)) throw new ApiError(403, "insufficient_scope", "This token is read-only.");
    if (!t.lastUsedAt || Date.now() - t.lastUsedAt.getTime() > 60_000) {
      await prisma.apiToken.update({ where: { id: t.id }, data: { lastUsedAt: new Date() } }).catch(() => undefined);
    }
    ctx = { orgId: t.organizationId, db: forOrg(t.organizationId), userId: null, role: TOKEN_ROLE, via: "token" };
    if (!hit(`api:t:${t.id}`, 120, 60_000).ok) throw new ApiError(429, "rate_limited", "Too many requests. Try again in a minute.");
  } else {
    if (req.headers.get("authorization")) throw new ApiError(401, "unauthorized", "Malformed API token.");
    const u = await getUser();
    if (!u) throw new ApiError(401, "unauthorized", "Sign in or send an API token.");
    if (write && !sameOrigin(req.headers.get("origin"), req.headers.get("host"))) throw new ApiError(403, "cross_site", "Cross-site request blocked.");
    ctx = { orgId: u.orgId, db: forOrg(u.orgId), userId: u.id, role: u.role, via: "session" };
    if (!hit(`api:u:${u.id}`, 120, 60_000).ok) throw new ApiError(429, "rate_limited", "Too many requests. Try again in a minute.");
  }

  if (opts.roles && !opts.roles.includes(ctx.role)) throw new ApiError(403, "forbidden", "Your role does not allow this.");
  await requireEntitlement(ctx.orgId, opts.feature);
  return ctx;
}
