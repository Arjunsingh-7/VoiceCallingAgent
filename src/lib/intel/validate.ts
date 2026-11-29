/**
 * Answer validation and normalization (pure, unit-tested). Turns what a caller said — in English, Hindi or
 * Hinglish — into a typed value for one question: "25 lakh" → 2500000, "haan ji" → true, "kal" → tomorrow's
 * date, "98765 43210" → "+919876543210". It never guesses: anything ambiguous fails with a reason the agent
 * can use to ask again.
 */
import { toE164 } from "../phone";
import type { FieldDef } from "./types";

export type ValidateOptions = { now?: Date; timezone?: string; defaultCountry?: string };
export type ValidationResult = { ok: true; value: unknown; display: string } | { ok: false; reason: string };

const fail = (reason: string): ValidationResult => ({ ok: false, reason });
const ok = (value: unknown, display: string): ValidationResult => ({ ok: true, value, display });

/** Devanagari digits → ASCII digits. */
export function asciiDigits(s: string) {
  return s.replace(/[०-९]/g, (d) => String("०१२३४५६७८९".indexOf(d)));
}

/** Lower-case, trimmed, punctuation-light text for matching. */
export function norm(s: string) {
  return asciiDigits(s)
    .toLowerCase()
    .normalize("NFC")
    .replace(/[“”"'`’.,!?;:()[\]{}।|]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

// ------------------------------------------------------------------ yes / no

const YES = [
  "yes", "yeah", "yep", "yup", "ya", "sure", "ok", "okay", "of course", "correct", "right", "definitely", "absolutely", "true", "affirmative",
  "haan", "han", "haa", "ha", "haanji", "haan ji", "ji haan", "ji ha", "ji", "bilkul", "theek hai", "thik hai", "sahi", "zaroor", "jaroor", "hanji",
  "हाँ", "हां", "हा", "जी", "जी हाँ", "जी हां", "बिल्कुल", "ठीक है", "सही", "ज़रूर", "जरूर",
];
const NO = [
  "no", "nope", "nah", "not", "never", "negative", "false", "dont", "don't", "do not",
  "nahi", "nahin", "nai", "na", "naa", "mat", "bilkul nahi", "ji nahi",
  "नहीं", "नही", "ना", "मत", "जी नहीं",
];

export function parseYesNo(raw: string): boolean | null {
  const t = norm(raw);
  if (!t) return null;
  const words = t.split(" ");
  const has = (list: string[]) => list.some((w) => (w.includes(" ") ? ` ${t} `.includes(` ${w} `) : words.includes(w)));
  // Negations win ("haan, nahi chahiye" is a no; "not sure" is not a yes).
  const isNo = has(NO);
  const isYes = has(YES);
  if (isNo && !isYes) return false;
  if (isYes && !isNo) return true;
  if (isNo && isYes) {
    // "ji nahi", "bilkul nahi": the negation decides.
    return /(nahi|nahin|नहीं|नही|\bno\b|\bnot\b)/.test(t) ? false : null;
  }
  return null;
}

// ------------------------------------------------------------------ numbers

const MULTIPLIERS: [RegExp, number][] = [
  [/^(crore|crores|cr|करोड़|करोड)$/, 10_000_000],
  [/^(lakh|lakhs|lac|lacs|l|लाख)$/, 100_000],
  [/^(thousand|k|hazaar|hazar|hajar|हज़ार|हजार)$/, 1_000],
  [/^(million|mn|m)$/, 1_000_000],
  [/^(hundred|sau|सौ)$/, 100],
];

const WORDS: Record<string, number> = {
  zero: 0, one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10, eleven: 11, twelve: 12,
  fifteen: 15, twenty: 20, thirty: 30, forty: 40, fifty: 50, hundred: 100,
  ek: 1, do: 2, teen: 3, char: 4, chaar: 4, paanch: 5, panch: 5, chhe: 6, saat: 7, aath: 8, nau: 9, das: 10, bees: 20, pachas: 50, pachaas: 50,
  "एक": 1, "दो": 2, "तीन": 3, "चार": 4, "पांच": 5, "पाँच": 5, "दस": 10, "बीस": 20, "पचास": 50,
};

/** "25 lakh" → 2500000, "1.5 crore" → 15000000, "50k" → 50000, "2,50,000" → 250000, "do lakh" → 200000. */
export function parseNumber(raw: string): number | null {
  // Keep decimal points and drop thousands separators before the general clean-up.
  const pre = asciiDigits(raw).toLowerCase().replace(/(\d),(?=\d)/g, "$1").replace(/(\d)\.(\d)/g, "$1DOT$2");
  const t = norm(pre).replace(/(\d)dot(\d)/g, "$1.$2").replace(/(\d)\s*(k|l|cr|lakh|lakhs|crore|crores|lac)\b/g, "$1 $2");
  const tokens = t.split(" ").filter(Boolean);
  let total = 0;
  let current: number | null = null;
  let found = false;
  for (const tok of tokens) {
    const num = /^-?\d+(\.\d+)?$/.test(tok) ? Number(tok) : tok in WORDS ? WORDS[tok] : null;
    if (num !== null) {
      if (current !== null) total += current; // "5 10" — keep adding (rare)
      current = num;
      found = true;
      continue;
    }
    const mult = MULTIPLIERS.find(([re]) => re.test(tok));
    if (mult && (current !== null || found)) {
      total += (current ?? 1) * mult[1];
      current = null;
      found = true;
    }
  }
  if (!found) return null;
  const value = total + (current ?? 0);
  return Number.isFinite(value) ? Math.round(value * 100) / 100 : null;
}

// ------------------------------------------------------------------ dates

const WEEKDAYS: Record<string, number> = {
  sunday: 0, monday: 1, tuesday: 2, wednesday: 3, thursday: 4, friday: 5, saturday: 6,
  ravivar: 0, somvar: 1, mangalvar: 2, budhvar: 3, guruvar: 4, shukravar: 5, shanivar: 6,
  "रविवार": 0, "सोमवार": 1, "मंगलवार": 2, "बुधवार": 3, "गुरुवार": 4, "शुक्रवार": 5, "शनिवार": 6,
};
const MONTHS: Record<string, number> = {
  jan: 1, january: 1, feb: 2, february: 2, mar: 3, march: 3, apr: 4, april: 4, may: 5, jun: 6, june: 6, jul: 7, july: 7,
  aug: 8, august: 8, sep: 9, sept: 9, september: 9, oct: 10, october: 10, nov: 11, november: 11, dec: 12, december: 12,
};

const iso = (y: number, m: number, d: number) => `${y}-${String(m).padStart(2, "0")}-${String(d).padStart(2, "0")}`;
function realDate(y: number, m: number, d: number) {
  const dt = new Date(Date.UTC(y, m - 1, d));
  return dt.getUTCFullYear() === y && dt.getUTCMonth() === m - 1 && dt.getUTCDate() === d ? iso(y, m, d) : null;
}
function todayParts(now: Date, timezone: string) {
  const [y, m, d] = new Intl.DateTimeFormat("en-CA", { timeZone: timezone }).format(now).split("-").map(Number);
  return { y, m, d, dow: new Date(Date.UTC(y, m - 1, d)).getUTCDay() };
}
const addDays = (y: number, m: number, d: number, n: number) => {
  const dt = new Date(Date.UTC(y, m - 1, d + n));
  return iso(dt.getUTCFullYear(), dt.getUTCMonth() + 1, dt.getUTCDate());
};

/** ISO date (YYYY-MM-DD) from "2026-12-05", "5/12/2026", "5 Dec", "tomorrow", "kal", "parso", "next Monday", "shanivar". */
export function parseDate(raw: string, now = new Date(), timezone = "Asia/Kolkata"): string | null {
  const t = norm(raw);
  const today = todayParts(now, timezone);
  let m = t.match(/\b(\d{4})-(\d{1,2})-(\d{1,2})\b/);
  if (m) return realDate(+m[1], +m[2], +m[3]);
  m = t.match(/\b(\d{1,2})[/-](\d{1,2})[/-](\d{2,4})\b/); // Indian order: day/month/year
  if (m) return realDate(m[3].length === 2 ? 2000 + +m[3] : +m[3], +m[2], +m[1]);
  m = t.match(/\b(\d{1,2})(?:st|nd|rd|th)?\s+([a-z]+)(?:\s+(\d{4}))?\b/);
  if (m && MONTHS[m[2]]) {
    const y = m[3] ? +m[3] : today.y;
    const d = realDate(y, MONTHS[m[2]], +m[1]);
    // A day-month without a year that has already passed means next year.
    if (d && !m[3] && d < iso(today.y, today.m, today.d)) return realDate(y + 1, MONTHS[m[2]], +m[1]);
    return d;
  }
  m = t.match(/\b([a-z]+)\s+(\d{1,2})(?:st|nd|rd|th)?(?:\s+(\d{4}))?\b/);
  if (m && MONTHS[m[1]]) return realDate(m[3] ? +m[3] : today.y, MONTHS[m[1]], +m[2]);
  if (/\b(today|aaj|tonight)\b|आज/.test(t)) return iso(today.y, today.m, today.d);
  if (/\b(day after tomorrow|parso|parson)\b|परसों/.test(t)) return addDays(today.y, today.m, today.d, 2);
  // "kal" means tomorrow or yesterday in Hindi; in booking context it is tomorrow.
  if (/\b(tomorrow|kal|kl)\b|कल/.test(t)) return addDays(today.y, today.m, today.d, 1);
  const wd = Object.keys(WEEKDAYS).find((w) => (/^[a-z]+$/.test(w) ? new RegExp(`\\b${w}\\b`).test(t) : t.includes(w)));
  if (wd) {
    let diff = (WEEKDAYS[wd] - today.dow + 7) % 7;
    if (diff === 0 || /\bnext\b|agle|अगले/.test(t)) diff = diff === 0 ? 7 : diff;
    return addDays(today.y, today.m, today.d, diff);
  }
  return null;
}

// ------------------------------------------------------------------ choices

/** Common Hinglish / Hindi words for frequent options. */
const SYNONYMS: Record<string, string[]> = {
  buy: ["kharid", "khareed", "kharidna", "khareedna", "purchase", "kharidni", "खरीद", "खरीदना"],
  rent: ["kiraya", "kiraye", "kiraaya", "rental", "lease", "किराया", "किराए"],
  sell: ["bech", "bechna", "bechni", "sale", "बेच", "बेचना"],
  new: ["naya", "nayi", "pehli baar", "pehli bar", "first", "first time", "पहली"],
  returning: ["purana", "follow up", "followup", "dobara", "again", "follow-up", "दोबारा"],
  cash: ["nakad", "नकद"],
  loan: ["home loan", "emi", "finance", "lon", "लोन"],
  today: ["aaj", "आज"],
  urgent: ["jaldi", "turant", "abhi", "asap", "जल्दी", "तुरंत"],
};

function editDistance(a: string, b: string) {
  if (Math.abs(a.length - b.length) > 2) return 99;
  const dp = Array.from({ length: a.length + 1 }, (_, i) => [i, ...Array(b.length).fill(0)]);
  for (let j = 1; j <= b.length; j++) dp[0][j] = j;
  for (let i = 1; i <= a.length; i++)
    for (let j = 1; j <= b.length; j++) dp[i][j] = Math.min(dp[i - 1][j] + 1, dp[i][j - 1] + 1, dp[i - 1][j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
  return dp[a.length][b.length];
}

/** The option a phrase refers to, or null when none (or more than one) match. */
export function matchOption(raw: string, options: string[]): string | null {
  const t = norm(raw);
  if (!t) return null;
  const compact = (s: string) => norm(s).replace(/\s+/g, "");
  const exact = options.find((o) => norm(o) === t || compact(o) === t.replace(/\s+/g, ""));
  if (exact) return exact;
  const hits = new Set<string>();
  const words = t.split(" ");
  for (const o of options) {
    const on = norm(o);
    if (on.length >= 2 && (` ${t} `.includes(` ${on} `) || (on.length >= 4 && t.includes(on)))) hits.add(o);
    const syn = SYNONYMS[on] ?? SYNONYMS[on.split(" ")[0]];
    if (syn?.some((s) => t.includes(norm(s)))) hits.add(o);
    if (on.length >= 5 && words.some((w) => w.length >= 4 && editDistance(w, on) <= 1)) hits.add(o);
  }
  return hits.size === 1 ? [...hits][0] : null;
}

// ------------------------------------------------------------------ validate one answer

const EMAIL = /^[^\s@]+@[^\s@]+\.[a-z]{2,}$/i;

export function validateAnswer(field: FieldDef, raw: string, opts: ValidateOptions = {}): ValidationResult {
  const now = opts.now ?? new Date();
  const tz = opts.timezone ?? "Asia/Kolkata";
  const text = String(raw ?? "").trim();
  const v = field.validation ?? {};
  if (!text) return fail("No answer was given.");

  const textChecks = (s: string, defaultMax: number): ValidationResult => {
    const max = v.maxLength ?? defaultMax;
    if (s.length < (v.minLength ?? 1)) return fail(`The answer is too short (at least ${v.minLength} characters).`);
    if (s.length > max) return fail(`The answer is too long (at most ${max} characters).`);
    if (v.pattern) {
      let re: RegExp | null = null;
      try {
        re = new RegExp(v.pattern, "i");
      } catch {
        re = null;
      }
      if (re && !re.test(s)) return fail("The answer is not in the expected format.");
    }
    return ok(s, s);
  };

  switch (field.type) {
    case "short_text":
    case "custom":
      return textChecks(text, 300);
    case "long_text":
      return textChecks(text, 2000);
    case "location":
      return text.length < 2 ? fail("Please get the area or city.") : textChecks(text, 300);
    case "number": {
      const n = parseNumber(text);
      if (n === null) return fail("A number was expected (for example 25 lakh or 50,000).");
      if (v.min !== undefined && n < v.min) return fail(`The number must be at least ${v.min}.`);
      if (v.max !== undefined && n > v.max) return fail(`The number must be at most ${v.max}.`);
      return ok(n, n.toLocaleString("en-IN"));
    }
    case "yes_no": {
      const b = parseYesNo(text);
      return b === null ? fail("A clear yes or no was expected.") : ok(b, b ? "Yes" : "No");
    }
    case "single_choice": {
      if (!field.options.length) return textChecks(text, 300);
      const o = matchOption(text, field.options);
      return o ? ok(o, o) : fail(`Expected one of: ${field.options.join(", ")}.`);
    }
    case "multiple_choice": {
      if (!field.options.length) return textChecks(text, 300);
      const parts = norm(text).split(/\s*(?:,|\band\b|\baur\b|\bor\b|\bya\b|\/|&|और|या)\s*/).filter(Boolean);
      const picked = [...new Set(parts.map((p) => matchOption(p, field.options)).filter((x): x is string => Boolean(x)))];
      if (!picked.length) {
        const whole = field.options.filter((o) => norm(text).includes(norm(o)));
        if (!whole.length) return fail(`Expected one or more of: ${field.options.join(", ")}.`);
        return ok(whole, whole.join(", "));
      }
      return ok(picked, picked.join(", "));
    }
    case "date": {
      const d = parseDate(text, now, tz);
      if (!d) return fail("A date was expected (for example 5 December or tomorrow).");
      if (v.futureOnly && d < new Intl.DateTimeFormat("en-CA", { timeZone: tz }).format(now)) return fail("The date must be today or later.");
      return ok(d, d);
    }
    case "phone": {
      const digits = asciiDigits(text).replace(/[^\d+]/g, "");
      const p = digits.length >= 8 ? toE164(digits, opts.defaultCountry ?? "+91") : null;
      return p ? ok(p, p) : fail("A full phone number was expected.");
    }
    case "email": {
      const e = asciiDigits(text)
        .toLowerCase()
        .trim()
        .replace(/\s+(at|ऐट)\s+/g, "@")
        .replace(/\s+(dot|डॉट)\s+/g, ".")
        .replace(/\s+/g, "");
      return EMAIL.test(e) ? ok(e, e) : fail("A valid email address was expected.");
    }
    default:
      return textChecks(text, 300);
  }
}

/** Plain value for comparisons and exports. */
export function displayValue(v: unknown): string {
  if (v === null || v === undefined) return "";
  if (typeof v === "boolean") return v ? "Yes" : "No";
  if (Array.isArray(v)) return v.map(String).join(", ");
  if (typeof v === "number") return String(v);
  return String(v);
}
