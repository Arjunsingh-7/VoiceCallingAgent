"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { audit } from "@/lib/audit";
import { requireUser } from "@/lib/auth/guard";
import { isPlatformAdmin } from "@/lib/auth/platform";
import { customerMessage } from "@/lib/white-label";
import { orgEntitlement } from "@/lib/billing/entitlement";
import { loadOrg } from "@/lib/org";
import { hit } from "@/lib/rate-limit";
import { MANAGERS } from "@/lib/roles";
import { PROVIDER_NAME, parseAddNumberForm } from "@/lib/telephony/numbers-core";
import { NumberSetupError, addPhoneNumber, assignPhoneNumber, provision, removePhoneNumber } from "@/lib/telephony/vapi-numbers";
import type { ActionState } from "../actions";

const ok = (msg: string): ActionState => ({ ok: msg, at: Date.now() });
const fail = (msg: string): ActionState => ({ error: msg, at: Date.now() });
const uuid = z.string().uuid();
const agentIdOf = (fd: FormData) => {
  const n = Number(String(fd.get("agentId") ?? ""));
  return Number.isSafeInteger(n) && n > 0 ? n : null;
};

/** Owner / manager, active plan, a loaded organization, and a small rate limit (each action calls Vapi). */
async function gate(opts: { platformOnly?: boolean } = { platformOnly: true }) {
  const user = await requireUser(MANAGERS);
  // White-label: numbers are bought, connected and removed by the platform team; a customer only chooses
  // which of its agents answers a number.
  if (opts.platformOnly && !(await isPlatformAdmin(user))) return { error: "Phone numbers are set up by our team. Please contact support." } as const;
  const ent = await orgEntitlement(user.orgId);
  if (!ent.active) return { error: ent.message ?? "Choose a plan to add phone numbers." } as const;
  if (!hit(`numbers:${user.orgId}`, 20, 10 * 60_000).ok) return { error: "Too many changes in a short time. Wait a few minutes." } as const;
  const org = await loadOrg(user.orgId);
  if (!org) return { error: "Workspace not found." } as const;
  return { user, org } as const;
}

const message = (e: unknown) => (e instanceof NumberSetupError ? e.message : "Something went wrong. Please try again.");
const done = () => {
  revalidatePath("/app/numbers");
  revalidatePath("/app/agents");
};

export async function addNumber(_p: ActionState, fd: FormData): Promise<ActionState> {
  const g = await gate();
  if ("error" in g) return fail(g.error!);
  const parsed = parseAddNumberForm(fd);
  if (!parsed.success) return fail(parsed.error.issues.map((i) => i.message).join(" · "));
  const agentId = agentIdOf(fd);
  if (!agentId) return fail("Choose the agent that answers this number.");
  try {
    const row = await addPhoneNumber(g.org, parsed.data, agentId);
    await audit(g.user.orgId, g.user.id, "number.add", "PhoneNumber", row.id, { provider: parsed.data.provider, agentId });
    done();
    return ok(`${PROVIDER_NAME[parsed.data.provider]} number connected${row.number ? `: ${row.number}` : ""}.`);
  } catch (e) {
    await audit(g.user.orgId, g.user.id, "number.add_failed", "PhoneNumber", undefined, { provider: parsed.data.provider, agentId });
    done();
    return fail(message(e));
  }
}

export async function retryNumber(_p: ActionState, fd: FormData): Promise<ActionState> {
  const g = await gate();
  if ("error" in g) return fail(g.error!);
  const id = uuid.safeParse(fd.get("id"));
  if (!id.success) return fail("Invalid number.");
  try {
    await provision(g.org, id.data);
    await audit(g.user.orgId, g.user.id, "number.retry", "PhoneNumber", id.data);
    done();
    return ok("Connected.");
  } catch (e) {
    done();
    return fail(message(e));
  }
}

export async function assignNumber(_p: ActionState, fd: FormData): Promise<ActionState> {
  const g = await gate({ platformOnly: false });
  if ("error" in g) return fail(g.error!);
  const id = uuid.safeParse(fd.get("id"));
  const agentId = agentIdOf(fd);
  if (!id.success || !agentId) return fail("Choose an agent.");
  try {
    await assignPhoneNumber(g.org, id.data, agentId);
    await audit(g.user.orgId, g.user.id, "number.assign", "PhoneNumber", id.data, { agentId });
    done();
    return ok("Saved.");
  } catch (e) {
    if (!(await isPlatformAdmin(g.user))) return fail(customerMessage(message(e), "The number could not be moved right now. Please try again or contact support."));
    return fail(message(e));
  }
}

export async function removeNumber(_p: ActionState, fd: FormData): Promise<ActionState> {
  // Removing must work even after the trial ends (to clean up), so only the role is checked here.
  const user = await requireUser(MANAGERS);
  if (!(await isPlatformAdmin(user))) return fail("Phone numbers are removed by our team. Please contact support.");
  const org = await loadOrg(user.orgId);
  const id = uuid.safeParse(fd.get("id"));
  if (!org || !id.success) return fail("Invalid number.");
  try {
    await removePhoneNumber(org, id.data);
    await audit(user.orgId, user.id, "number.remove", "PhoneNumber", id.data);
    done();
    return ok("Removed.");
  } catch (e) {
    return fail(e instanceof NumberSetupError ? e.message : `Could not remove it at Vapi: ${e instanceof Error ? e.message.slice(0, 160) : "error"}`);
  }
}
