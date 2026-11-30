import "server-only";
import type { Call } from "@prisma/client";
import type { Org } from "./org";
import type { AppSettings } from "./settings";
import { checkWhen, labelFor, zonedDate } from "./call-logic";
import { toE164 } from "./phone";
import { emitEvent } from "./automation/events";
import { forOrg, type TenantDb } from "./tenant";
import { siteUrl } from "./site";
import type { SheetsConfig } from "./integrations/config";
import { upsertSheetRow } from "./integrations/google-sheets";
import { CONSULTATION_SHEET_HEADER, consultationRow, phoneEnding } from "./consultation-logic";

/**
 * "Yes, I'd like a consultation" during a call → an interested lead with name + mobile number, saved live by the
 * AI (book_consultation tool). Everything goes through the workspace's tenant client (org.db), so a
 * consultation is only ever visible to its own workspace. Repeating the tool on the same call updates the same
 * consultation (one per call), and the Google Sheet row is keyed by its id, so nothing is duplicated.
 */

export type BookConsultationInput = { name: string; phone?: string; date?: string; time?: string; topic?: string; email?: string };

type Reply = Record<string, unknown>;
export type BookResult = { saved: boolean; scheduled: boolean; reply: Reply };

/** The number the caller is calling from / was called on. */
function callerNumber(row: Pick<Call, "direction" | "fromNumber" | "toNumber">, refNumber: string | null | undefined) {
  if (refNumber) return refNumber;
  if (row.direction === "INBOUND") return row.fromNumber;
  if (row.direction === "OUTBOUND") return row.toNumber;
  return null;
}

export async function bookConsultation(
  org: Org,
  row: Call,
  ref: { customerNumber?: string | null } | null,
  input: BookConsultationInput,
  settings: Pick<AppSettings, "defaultCountry" | "timezone">,
  now = new Date(),
): Promise<BookResult> {
  const country = settings.defaultCountry;
  let phone: string | null = null;
  if (input.phone) {
    phone = toE164(input.phone, country);
    if (!phone) return { saved: false, scheduled: false, reply: { saved: false, need_phone: true, message: "That number does not look complete. Ask for the mobile number again, read it back digit by digit, then call book_consultation again." } };
  } else {
    const own = callerNumber(row, ref?.customerNumber);
    phone = own ? toE164(own, country) : null;
    if (!phone && row.contactId) phone = (await org.db.contact.findUnique({ where: { id: row.contactId }, select: { phone: true } }))?.phone ?? null;
    if (!phone) return { saved: false, scheduled: false, reply: { saved: false, need_phone: true, message: "No mobile number yet (browser call). Ask for their mobile number, read it back, then call book_consultation again with phone." } };
  }

  let when: Date | null = null;
  let timeProblem: string | null = null;
  if (input.date) {
    const d = zonedDate(input.date, input.time ?? "11:00", settings.timezone);
    timeProblem = checkWhen(d, now);
    if (!timeProblem) when = d;
  }
  const label = when ? labelFor(when, settings.timezone) : null;
  const name = input.name.trim().slice(0, 120);

  // The CRM contact (real calls only; browser tests never touch the CRM).
  let contactId = row.contactId;
  if (!row.isTest) {
    if (contactId) {
      const c = await org.db.contact.findUnique({ where: { id: contactId }, select: { name: true, status: true, email: true } });
      await org.db.contact.update({
        where: { id: contactId },
        data: {
          ...(c && !c.name ? { name } : {}),
          ...(c && !c.email && input.email ? { email: input.email } : {}),
          // Never overrule a stronger or final state (appointment, won, lost, do-not-call).
          ...(c && (c.status === "NEW" || c.status === "CONTACTED") ? { status: "INTERESTED" as const } : {}),
        },
      });
    } else {
      const c = await org.db.contact.upsert({
        where: { organizationId_phone: { organizationId: org.id, phone } },
        create: { phone, name, email: input.email ?? null, status: "INTERESTED", source: "call" } as never,
        update: {},
        select: { id: true },
      });
      contactId = c.id;
    }
  }

  const data = {
    name, phone, email: input.email ?? null, topic: input.topic?.slice(0, 300) || null,
    preferredAt: when, preferredLabel: label, status: when ? "scheduled" : "interested",
  };
  const consultation = await org.db.consultation.upsert({
    where: { callId: row.id },
    create: { ...data, callId: row.id, contactId, agentId: row.agentId, isTest: row.isTest } as never,
    update: data,
    select: { id: true, updatedAt: true },
  });

  if (when && !row.isTest) {
    const dup = await org.db.appointment.findFirst({ where: { callId: row.id, startsAt: when }, select: { id: true } });
    if (!dup) await org.db.appointment.create({ data: { contactId, callId: row.id, startsAt: when, label, notes: `Consultation${data.topic ? `: ${data.topic}` : ""}` } as never });
  }

  await emitEvent(
    org,
    "consultation.requested",
    { consultationId: consultation.id, callId: row.id, isTest: row.isTest, name, phone, email: data.email, topic: data.topic, preferredAt: when?.toISOString() ?? null, preferredLabel: label, status: data.status, response: "interested" },
    `${consultation.id}:${consultation.updatedAt.getTime()}`,
  );

  const ending = phoneEnding(phone);
  return {
    saved: true,
    scheduled: Boolean(when),
    reply: {
      saved: true,
      name,
      phone_ends_with: ending,
      ...(label ? { when: label } : {}),
      say: `Confirm briefly: their consultation request is saved${label ? ` for ${label}` : ""} and the team will call them on the number ending ${ending.split("").join(" ")}.`,
      ...(timeProblem ? { time_problem: `${timeProblem} Ask for another day and time and call book_consultation again, or say the team will fix a time.` } : {}),
    },
  };
}

/** Write one consultation to the customer's Google Sheet (row keyed by Consultation ID). */
export async function syncConsultationToSheet(organizationId: number, cfg: SheetsConfig, consultationId: number): Promise<"updated" | "appended" | "missing"> {
  const db = forOrg(organizationId);
  const c = await db.consultation.findUnique({
    where: { id: consultationId },
    select: { id: true, createdAt: true, name: true, phone: true, email: true, topic: true, preferredLabel: true, status: true, isTest: true, callId: true, agent: { select: { name: true } } },
  });
  if (!c) return "missing";
  return upsertSheetRow(cfg, CONSULTATION_SHEET_HEADER, consultationRow({ ...c, agentName: c.agent?.name ?? null }, siteUrl()));
}

export const CONSULTATION_PAGE_SIZE = 50;
export const MAX_CONSULTATION_EXPORT = 20_000;

export type ConsultationFilter = { status?: string | null; tests?: boolean; q?: string | null };

export function consultationWhere(f: ConsultationFilter) {
  const q = f.q?.trim().slice(0, 80);
  return {
    ...(f.tests ? {} : { isTest: false }),
    ...(f.status ? { status: f.status } : {}),
    ...(q ? { OR: [{ name: { contains: q, mode: "insensitive" as const } }, { phone: { contains: q.replace(/[^\d+]/g, "") || q } }, { topic: { contains: q, mode: "insensitive" as const } }] } : {}),
  };
}

export const consultationSelect = {
  id: true, createdAt: true, name: true, phone: true, email: true, topic: true, preferredAt: true, preferredLabel: true,
  status: true, isTest: true, callId: true, agent: { select: { name: true } },
} as const;

export async function listConsultations(db: TenantDb, f: ConsultationFilter, page: number) {
  const where = consultationWhere(f);
  const [count, rows] = await Promise.all([
    db.consultation.count({ where }),
    db.consultation.findMany({ where, orderBy: { createdAt: "desc" }, skip: (page - 1) * CONSULTATION_PAGE_SIZE, take: CONSULTATION_PAGE_SIZE, select: consultationSelect }),
  ]);
  return { count, pages: Math.max(1, Math.ceil(count / CONSULTATION_PAGE_SIZE)), rows };
}
