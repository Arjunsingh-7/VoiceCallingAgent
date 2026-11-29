import "server-only";
import { redirect } from "next/navigation";
import { loadOrg } from "@/lib/org";
import { requireUser } from "./guard";

/**
 * The platform owner: a SUPER_ADMIN of the platform organization (usePlatformKeys). Only they see provider
 * keys, assign numbers / AI models to workspaces, set prices and adjust wallets (Admin console).
 */
export async function isPlatformAdmin(user: { orgId: number; role: string }): Promise<boolean> {
  if (user.role !== "SUPER_ADMIN") return false;
  const org = await loadOrg(user.orgId);
  return Boolean(org?.usePlatformKeys);
}

export async function requirePlatformAdmin() {
  const user = await requireUser(["SUPER_ADMIN"]);
  if (!(await isPlatformAdmin(user))) redirect("/app?denied=1");
  return user;
}
