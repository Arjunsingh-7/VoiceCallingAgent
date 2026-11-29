import "server-only";
import { customerMessage } from "../white-label";
import { audit } from "../audit";
import { DialError, dialContact, dialerStatus } from "../dialer";
import { loadOrg } from "../org";
import { toE164 } from "../phone";
import { getSettings } from "../settings";
import type { ApiContext } from "./auth";
import { ApiError, badRequest, notFound } from "./errors";
import { callRequestSchema, callbackSchema, checkFuture, contactUpsertSchema, mergeFields } from "./inbound-schemas";

/**
 * Incoming automation API: n8n (or any tool) creates / updates leads, asks for a call, or schedules a
 * callback. Every call request goes through the same rules as the dialer: plan, Do-Not-Call, consent,
 * calling hours, monthly budget and the concurrency limit. Nothing here can call someone without consent.
 */

const refuse = (reason: string, message: string) => new ApiError(409, "call_refused", message, { reason });

async function ownAgent(ctx: ApiContext, agentId: number | undefined) {
  if (!agentId) return undefined;
  const a = await ctx.db.agent.findUnique({ where: { id: agentId }, select: { id: true, active: true } });
  if (!a) throw badRequest("agentId is not an agent of this workspace.");
  return a.id;
}

const contactOut = (c: { id: number; phone: string; name: string | null; email: string | null; company: string | null; city: string | null; status: string; tags: string[]; consentAt: Date | null; nextCallAt: Date | null; agentId: number | null; source: string }) => ({
  id: c.id, phone: c.phone, name: c.name, email: c.email, company: c.company, city: c.city, status: c.status, tags: c.tags,
  consent: Boolean(c.consentAt), consentAt: c.consentAt, nextCallAt: c.nextCallAt, agentId: c.agentId, source: c.source,
});

/** POST /contacts — create or update by phone number (E.164). */
export async function upsertContact(ctx: ApiContext, raw: unknown) {
  const b = contactUpsertSchema.parse(raw);
  const s = await getSettings(ctx.orgId);
  const phone = toE164(b.phone, s.defaultCountry);
  if (!phone) throw badRequest("phone is not a valid number. Use international format, e.g. +919876543210.");
  const agentId = await ownAgent(ctx, b.agentId);
  const existing = await ctx.db.contact.findFirst({ where: { phone } });
  const consentAt = b.consent === true ? existing?.consentAt ?? new Date() : b.consent === false ? null : undefined;
  const common = {
    ...(b.name !== undefined ? { name: b.name } : {}),
    ...(b.email !== undefined ? { email: b.email } : {}),
    ...(b.company !== undefined ? { company: b.company } : {}),
    ...(b.city !== undefined ? { city: b.city } : {}),
    ...(b.notes !== undefined ? { notes: b.notes } : {}),
    ...(agentId !== undefined ? { agentId } : {}),
    ...(consentAt !== undefined ? { consentAt } : {}),
  };
  const fields = mergeFields(existing?.fields, b.fields);
  const contact = existing
    ? await ctx.db.contact.update({
        where: { id: existing.id },
        data: { ...common, ...(b.tags ? { tags: [...new Set([...existing.tags, ...b.tags])].slice(0, 20) } : {}), ...(fields ? { fields } : {}) },
      })
    : await ctx.db.contact.create({
        data: { phone, ...common, tags: [...new Set(b.tags ?? [])], source: (b.source ?? "api").slice(0, 40), ...(fields ? { fields } : {}) } as never,
      });
  const dnc = Boolean(await ctx.db.doNotCall.findFirst({ where: { phone } }));
  await audit(ctx.orgId, ctx.userId, existing ? "api.contact.update" : "api.contact.create", "Contact", contact.id, { via: ctx.via, consent: b.consent ?? null });
  return { created: !existing, contact: { ...contactOut(contact), doNotCall: dnc || contact.status === "DNC" } };
}

async function findContact(ctx: ApiContext, contactId?: number, phoneRaw?: string) {
  if (contactId) return ctx.db.contact.findUnique({ where: { id: contactId } });
  const s = await getSettings(ctx.orgId);
  const phone = phoneRaw ? toE164(phoneRaw, s.defaultCountry) : null;
  if (!phone) throw badRequest("phone is not a valid number.");
  return ctx.db.contact.findFirst({ where: { phone } });
}

/** Refusals that apply to every call request and callback. */
async function guard(ctx: ApiContext, c: { phone: string; status: string; consentAt: Date | null }) {
  if (c.status === "DNC" || (await ctx.db.doNotCall.findFirst({ where: { phone: c.phone } }))) throw refuse("do_not_call", "This number is on the Do-Not-Call list.");
  if (!c.consentAt) throw refuse("no_consent", "No calling consent is recorded for this contact. Send consent: true on POST /contacts once the person has agreed.");
  // The dialer never calls these automatically, so a queued call or callback would silently never happen.
  if (["LOST", "WON", "APPOINTMENT"].includes(c.status)) throw refuse("status_excluded", `Contacts with status ${c.status} are not called automatically. Change the contact's status first.`);
}

/**
 * POST /calls — "queue" (default): the dialer calls the contact in its next round inside calling hours.
 * "now": placed at once if a line is free and the rules allow it; otherwise queued (busy) or refused.
 */
export async function requestCall(ctx: ApiContext, raw: unknown) {
  const b = callRequestSchema.parse(raw);
  const contact = await findContact(ctx, b.contactId, b.phone);
  if (!contact) throw notFound("Contact");
  await guard(ctx, contact);
  const agentId = await ownAgent(ctx, b.agentId);
  const org = await loadOrg(ctx.orgId);
  if (!org) throw notFound("Workspace");
  const s = await getSettings(ctx.orgId);
  if (contact.attempts >= s.maxAttempts) throw refuse("max_attempts", `This contact has already been called ${contact.attempts} times (limit ${s.maxAttempts}).`);
  const status = await dialerStatus(org);
  if (!status.providers.length) throw refuse("no_provider", "The calling line is not ready yet. Activate your agent on the Agents page, or contact support.");
  if (status.spentCents >= status.budgetCents) throw refuse("budget", "The monthly calling budget is used up.");

  const queue = async (why: string | null) => {
    const at = b.at ? new Date(b.at) : new Date();
    const bad = checkFuture(at);
    if (bad) throw badRequest(`at: ${bad}`);
    await ctx.db.contact.update({ where: { id: contact.id }, data: { nextCallAt: at, ...(agentId ? { agentId } : {}) } });
    await audit(ctx.orgId, ctx.userId, "api.call.queue", "Contact", contact.id, { via: ctx.via, at: at.toISOString() });
    const warnings = [...(s.outboundEnabled ? [] : ["Automatic calling is switched off in Settings: the call waits until it is switched on."]), ...(why ? [why] : [])];
    return { status: "queued" as const, contactId: contact.id, nextCallAt: at.toISOString(), warnings };
  };

  if (b.mode === "queue") return queue(null);
  if (!s.outboundEnabled) throw refuse("outbound_off", "Automatic calling is switched off in Settings.");
  if (!status.inWindow) throw refuse("outside_hours", `Outside calling hours (${s.callingStart}–${s.callingEnd}, ${s.timezone}). Use mode "queue" to call in the next window.`);
  if (status.free === 0) return queue(`All ${s.maxConcurrent} lines are busy: queued for the next free line.`);
  try {
    // manual: false — the dialer itself checks consent, Do-Not-Call and the plan again.
    const call = await dialContact(org, contact.id, { agentId });
    await audit(ctx.orgId, ctx.userId, "api.call.start", "Call", call.id, { via: ctx.via, contactId: contact.id });
    // White-label: the API never names the voice platform or carrier behind the call.
    return { status: "started" as const, contactId: contact.id, callId: call.id };
  } catch (e) {
    if (e instanceof DialError) throw refuse("provider_error", customerMessage(e.message, "The call could not be placed right now. Please try again in a minute.").slice(0, 300));
    throw refuse("not_allowed", e instanceof Error ? customerMessage(e.message, "The call could not be placed.").slice(0, 300) : "The call could not be placed.");
  }
}

/** POST /contacts/{id}/callback — the dialer calls them at `at` (inside calling hours). */
export async function scheduleCallback(ctx: ApiContext, contactId: number, raw: unknown) {
  const b = callbackSchema.parse(raw);
  const contact = await ctx.db.contact.findUnique({ where: { id: contactId } });
  if (!contact) throw notFound("Contact");
  await guard(ctx, contact);
  const agentId = await ownAgent(ctx, b.agentId);
  const at = new Date(b.at);
  const bad = checkFuture(at);
  if (bad) throw badRequest(`at: ${bad}`);
  await ctx.db.contact.update({ where: { id: contact.id }, data: { nextCallAt: at, attempts: 0, ...(agentId ? { agentId } : {}) } });
  const task = await ctx.db.task.create({
    data: { type: "CALLBACK", title: `Callback (API): ${at.toISOString().slice(0, 16).replace("T", " ")} UTC`, details: b.note ?? "Scheduled through the API. The dialer calls them at this time.", dueAt: at, contactId: contact.id } as never,
  });
  await audit(ctx.orgId, ctx.userId, "api.callback", "Contact", contact.id, { via: ctx.via, at: at.toISOString() });
  return { status: "scheduled" as const, contactId: contact.id, taskId: task.id, nextCallAt: at.toISOString() };
}
