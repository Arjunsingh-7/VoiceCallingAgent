"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { requireUser } from "@/lib/auth/guard";
import { PlanRequiredError, requireEntitlement } from "@/lib/billing/entitlement";
import { createApiToken, revokeApiToken } from "@/lib/intel-admin/tokens";
import { ADMINS } from "@/lib/roles";

export type TokenState = { ok?: string; error?: string; token?: string; at?: number } | undefined;

export async function createTokenAction(_p: TokenState, fd: FormData): Promise<TokenState> {
  try {
    const user = await requireUser(ADMINS);
    await requireEntitlement(user.orgId, "integrations");
    const { token } = await createApiToken({ id: user.orgId, db: user.db }, user.id, { name: fd.get("name"), scopes: fd.getAll("scopes").map(String) });
    revalidatePath("/app/developers");
    return { ok: "Token created. Copy it now — it is shown only once.", token, at: Date.now() };
  } catch (e) {
    if (e instanceof z.ZodError) return { error: e.issues.map((i) => i.message).join(" · "), at: Date.now() };
    if (e instanceof PlanRequiredError) return { error: e.message, at: Date.now() };
    return { error: e instanceof Error ? e.message.slice(0, 200) : "Could not create the token.", at: Date.now() };
  }
}

export async function revokeTokenAction(fd: FormData) {
  const user = await requireUser(ADMINS);
  const id = String(fd.get("id") ?? "");
  if (!/^[0-9a-f-]{36}$/i.test(id)) return;
  await revokeApiToken({ id: user.orgId, db: user.db }, user.id, id);
  revalidatePath("/app/developers");
}
