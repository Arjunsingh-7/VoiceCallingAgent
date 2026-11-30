/**
 * "Connect me to a person": the departments an agent may hand a caller over to (Sales, Technical support,
 * Accounts …). Pure helpers (unit-tested): parsing what is stored on the agent, reading the edit form, and
 * the Vapi transferCall destinations + prompt lines built from them.
 */

export type TransferTarget = { name: string; number: string; when: string };

export const MAX_TRANSFER_TARGETS = 6;
const E164 = /^\+\d{8,15}$/;

const clean = (v: unknown, max: number) => (typeof v === "string" ? v.replace(/[\u0000-\u001f\u007f]/g, " ").replace(/\s+/g, " ").trim().slice(0, max) : "");

/** What is stored on Agent.transferTargets (JSON) → a safe list. Anything malformed is dropped. */
export function parseTransferTargets(raw: unknown): TransferTarget[] {
  if (!Array.isArray(raw)) return [];
  const out: TransferTarget[] = [];
  const seen = new Set<string>();
  for (const r of raw) {
    if (!r || typeof r !== "object") continue;
    const o = r as Record<string, unknown>;
    const name = clean(o.name, 40);
    const number = clean(o.number, 20).replace(/[\s-]/g, "");
    const when = clean(o.when, 200);
    if (name.length < 2 || !E164.test(number) || seen.has(name.toLowerCase())) continue;
    seen.add(name.toLowerCase());
    out.push({ name, number, when });
    if (out.length >= MAX_TRANSFER_TARGETS) break;
  }
  return out;
}

/**
 * Rows from the agent form (fields transfer_name_N / transfer_number_N / transfer_when_N). Returns the list or
 * a message for the first row that is half filled or invalid. Empty rows are ignored.
 */
export function readTransferForm(get: (key: string) => string): { targets: TransferTarget[] } | { error: string } {
  const targets: TransferTarget[] = [];
  const seen = new Set<string>();
  for (let i = 0; i < MAX_TRANSFER_TARGETS; i++) {
    const name = clean(get(`transfer_name_${i}`), 40);
    const number = clean(get(`transfer_number_${i}`), 20).replace(/[\s-]/g, "");
    const when = clean(get(`transfer_when_${i}`), 200);
    if (!name && !number && !when) continue;
    const row = `Team ${i + 1}`;
    if (name.length < 2) return { error: `${row}: give the team a name, e.g. Sales or Technical support.` };
    if (!E164.test(number)) return { error: `${row} (${name}): phone number in +E.164 format, e.g. +919876543210.` };
    if (seen.has(name.toLowerCase())) return { error: `${row}: "${name}" is listed twice.` };
    seen.add(name.toLowerCase());
    targets.push({ name, number, when });
  }
  return { targets };
}

/** Vapi transferCall destinations. The model picks one by its description; the legacy single number stays as "a team member". */
export function transferDestinations(targets: TransferTarget[], fallbackNumber: string | null) {
  const list: Record<string, unknown>[] = targets.map((t) => ({
    type: "number",
    number: t.number,
    message: `Please hold, I am connecting you to our ${t.name} team.`,
    description: `${t.name}${t.when ? `: ${t.when}` : ""}`.slice(0, 240),
  }));
  if (fallbackNumber && E164.test(fallbackNumber) && !targets.some((t) => t.number === fallbackNumber)) {
    list.push({ type: "number", number: fallbackNumber, message: "Please hold, I am connecting you to a team member.", description: "Any other person / general enquiries" });
  }
  return list;
}

/** Prompt section that teaches the agent when and how to offer a hand-over (always with the caller's consent). */
export function transferPrompt(targets: TransferTarget[], fallbackNumber: string | null): string | null {
  if (!targets.length && !fallbackNumber) return null;
  const teams = targets.map((t) => `- ${t.name}${t.when ? ` — ${t.when}` : ""}`);
  if (fallbackNumber && !targets.some((t) => t.number === fallbackNumber)) teams.push("- A team member — anything else, or when the caller just wants a person");
  return `[Connecting the caller to a person]
Teams you can connect the caller to:
${teams.join("\n")}
- When the caller needs more detail than you can give, has a technical or account problem, or asks for a person, offer it in one short sentence, e.g. "For more details I can connect you to our ${targets[0]?.name ?? "team"} person right now — shall I connect you?"
- Transfer ONLY after the caller clearly says yes. Pick the team that matches what they need, say one short line ("Sure, connecting you now"), then use the transferCall tool with that team's number.
- If they say no, carry on helping, or offer a consultation / callback instead.
- Never read out the team's phone number.`;
}
