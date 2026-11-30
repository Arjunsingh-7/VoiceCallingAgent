/**
 * Consultations booked on a call — pure helpers (unit-tested): statuses, the spreadsheet row and masking.
 */

export const CONSULTATION_STATUSES = ["interested", "scheduled", "contacted", "done", "cancelled"] as const;
export type ConsultationStatus = (typeof CONSULTATION_STATUSES)[number];

export const CONSULTATION_STATUS_LABEL: Record<ConsultationStatus, { label: string; tone: "violet" | "indigo" | "sky" | "green" | "grey" }> = {
  interested: { label: "Interested", tone: "violet" },
  scheduled: { label: "Scheduled", tone: "indigo" },
  contacted: { label: "Contacted", tone: "sky" },
  done: { label: "Done", tone: "green" },
  cancelled: { label: "Cancelled", tone: "grey" },
};

export const isConsultationStatus = (v: unknown): v is ConsultationStatus => typeof v === "string" && (CONSULTATION_STATUSES as readonly string[]).includes(v);

/** Last four digits: enough for the agent to read back, never the whole number. */
export function phoneEnding(phone: string | null | undefined): string {
  const d = String(phone ?? "").replace(/\D/g, "");
  return d.length >= 4 ? d.slice(-4) : "";
}

/** Column A is the key: a consultation updated later (new time, status) updates its row instead of adding one. */
export const CONSULTATION_SHEET_HEADER = [
  "Consultation ID", "Date", "Name", "Mobile", "Email", "Response", "Preferred time", "Topic", "Status", "Agent", "Test call", "Call link",
];

export type ConsultationRowInput = {
  id: number;
  createdAt: Date;
  name: string;
  phone: string;
  email: string | null;
  topic: string | null;
  preferredLabel: string | null;
  status: string;
  isTest: boolean;
  callId: number | null;
  agentName: string | null;
};

/** Spreadsheet cells can be formulas: anything starting with = + - @ is written as plain text. */
export function safeCell(v: unknown): string {
  const s = v === null || v === undefined ? "" : String(v);
  return /^[=+\-@\t\r]/.test(s) ? `'${s}` : s;
}

export function consultationRow(c: ConsultationRowInput, appUrl: string, timeZone = "Asia/Kolkata"): string[] {
  const date = c.createdAt.toLocaleString("en-IN", { timeZone, day: "2-digit", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit" });
  const status = isConsultationStatus(c.status) ? CONSULTATION_STATUS_LABEL[c.status].label : c.status;
  return [
    String(c.id), date, c.name, c.phone, c.email ?? "", "Interested", c.preferredLabel ?? "", c.topic ?? "", status,
    c.agentName ?? "", c.isTest ? "yes" : "no", c.callId ? `${appUrl}/app/calls/${c.callId}` : "",
  ].map(safeCell);
}
