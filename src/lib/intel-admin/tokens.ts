import "server-only";
import { z } from "zod";
import { newApiToken, TOKEN_SCOPES } from "../api/token";
import { audit } from "../audit";
import type { TenantDb } from "../tenant";

/** Workspace API tokens (Developers page). The token is shown once; only its hash is stored. */

export const TokenInput = z.object({
  name: z.string().trim().min(1, "Name the token, e.g. n8n production").max(80),
  scopes: z.array(z.enum(TOKEN_SCOPES)).min(1, "Choose at least one permission"),
});

export const MAX_TOKENS = 20;

export async function createApiToken(org: { id: number; db: TenantDb }, userId: number, raw: unknown) {
  const input = TokenInput.parse(raw);
  const active = await org.db.apiToken.count({ where: { revokedAt: null } });
  if (active >= MAX_TOKENS) throw new Error(`A workspace can have up to ${MAX_TOKENS} active tokens. Revoke one first.`);
  const { token, prefix, hash } = newApiToken();
  const row = await org.db.apiToken.create({ data: { organizationId: org.id, name: input.name, prefix, tokenHash: hash, scopes: [...new Set(input.scopes)], createdById: userId } });
  await audit(org.id, userId, "api_token.create", "ApiToken", row.id, { name: input.name, scopes: input.scopes });
  return { id: row.id, token };
}

export async function revokeApiToken(org: { id: number; db: TenantDb }, userId: number, id: string) {
  const res = await org.db.apiToken.updateMany({ where: { id, revokedAt: null }, data: { revokedAt: new Date() } });
  if (res.count) await audit(org.id, userId, "api_token.revoke", "ApiToken", id);
  return res.count > 0;
}

export async function listApiTokens(db: TenantDb) {
  return db.apiToken.findMany({
    orderBy: [{ revokedAt: "asc" }, { createdAt: "desc" }],
    select: { id: true, name: true, prefix: true, scopes: true, lastUsedAt: true, createdAt: true, revokedAt: true },
  });
}
