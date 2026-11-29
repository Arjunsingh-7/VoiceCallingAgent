/**
 * Evidence checks and call signals (pure, unit-tested).
 *
 * An answer is only "verified" when the customer actually said it: its words must appear in one of the
 * customer's transcript lines (Hindi in Devanagari and Hinglish in Latin letters are compared through the
 * same phonetic form). Values found by Vapi or an LLM are kept only with such evidence — nothing is invented.
 */
import { phoneticKey, transliterate } from "../knowledge/tokenize";
import { displayValue, norm, parseNumber } from "./validate";

const STOP = new Set(["the", "a", "an", "is", "are", "i", "my", "me", "it", "to", "of", "and", "hai", "hain", "ka", "ki", "ke", "se", "main", "mein", "mai", "toh", "to", "ji", "है", "का", "की", "के", "में", "मैं", "तो", "जी"]);

/** Phonetic tokens of a phrase (Devanagari is transliterated first). */
export function phoneticTokens(s: string): string[] {
  return norm(s)
    .split(" ")
    .filter((w) => w && !STOP.has(w))
    .map((w) => (/[ऀ-ॿ]/.test(w) ? transliterate(w) : w))
    .map((w) => phoneticKey(w))
    .filter((w) => w.length > 0);
}

/**
 * The customer line that supports `answer`, or null. A line supports it when it contains the whole
 * answer, or at least 60 % of the answer's meaningful words (phonetically), or — for numbers — the same number.
 */
export function findEvidence(answer: unknown, customerLines: string[]): string | null {
  const text = displayValue(answer).trim();
  if (!text) return null;
  const n = norm(text);
  const want = phoneticTokens(text);
  const num = typeof answer === "number" ? answer : /\d/.test(text) ? parseNumber(text) : null;
  for (const line of customerLines) {
    const ln = norm(line);
    if (!ln) continue;
    if (n.length >= 2 && ln.includes(n)) return line;
    if (num !== null && /\d|lakh|crore|hazaar|thousand|लाख|हज़ार/.test(ln)) {
      const lineNum = parseNumber(ln);
      if (lineNum !== null && Math.abs(lineNum - num) < 0.5) return line;
    }
    if (want.length) {
      const have = new Set(phoneticTokens(line));
      const hit = want.filter((w) => have.has(w)).length;
      if (hit / want.length >= 0.6) return line;
    }
  }
  return null;
}

/** For yes/no and choices the customer's words differ from the stored value ("haan ji" → Yes): check the original text. */
export function evidenceFor(originalText: string, normalizedValue: unknown, customerLines: string[]): string | null {
  return (originalText ? findEvidence(originalText, customerLines) : null) ?? findEvidence(normalizedValue, customerLines);
}

// ------------------------------------------------------------------ signals from the conversation

export type CallSignals = {
  interest: "high" | "medium" | "low" | "none";
  callbackRequested: boolean;
  notInterested: boolean;
  objections: string[];
  intent: string | null;
};

const has = (t: string, words: string[]) => words.some((w) => (/^[a-z ]+$/.test(w) ? new RegExp(`\\b${w}\\b`).test(t) : t.includes(w)));

const NOT_INTERESTED = ["not interested", "no interest", "dont call", "don't call", "do not call", "remove my number", "interested nahi", "interest nahi", "nahi chahiye", "mat karo call", "zarurat nahi", "जरूरत नहीं", "नहीं चाहिए", "रुचि नहीं"];
const HIGH = ["very interested", "definitely", "book it", "let's do it", "lets do it", "i want to buy", "ready to", "send me details", "when can i visit", "abhi chahiye", "jaldi chahiye", "pakka", "zaroor", "बिल्कुल चाहिए", "पक्का", "ज़रूर"];
const MEDIUM = ["interested", "sounds good", "tell me more", "maybe", "thinking about", "dekhte hain", "sochenge", "batao", "बताइए", "देखते हैं"];
const CALLBACK = ["call me later", "call back", "callback", "call tomorrow", "busy right now", "baad mein", "baad me", "kal call", "abhi busy", "बाद में", "कल कॉल"];
const OBJECTIONS: [string, string[]][] = [
  ["price too high", ["too expensive", "expensive", "costly", "too much", "mehenga", "mahanga", "budget nahi", "महंगा"]],
  ["needs to consult family", ["ask my wife", "ask my husband", "family se", "ghar pe", "discuss with", "परिवार"]],
  ["already has a provider", ["already have", "already using", "pehle se", "पहले से"]],
  ["timing not right", ["not now", "next year", "later this year", "abhi nahi", "अभी नहीं"]],
  ["trust / needs proof", ["is this a scam", "not sure", "trust", "bharosa", "भरोसा"]],
];

/** Interest, callback, not-interested and objections from the customer's words (English, Hindi, Hinglish). */
export function detectSignals(customerLines: string[], opts: { appointmentBooked?: boolean; callbackScheduled?: boolean; outcome?: string | null } = {}): CallSignals {
  const t = norm(customerLines.join(" \n "));
  const notInterested = opts.outcome === "NOT_INTERESTED" || opts.outcome === "DNC" || has(t, NOT_INTERESTED);
  const callbackRequested = Boolean(opts.callbackScheduled) || opts.outcome === "CALLBACK" || has(t, CALLBACK);
  const objections = OBJECTIONS.filter(([, words]) => has(t, words)).map(([label]) => label);
  let interest: CallSignals["interest"] = "none";
  if (!notInterested) {
    if (opts.appointmentBooked || opts.outcome === "INTERESTED" || has(t, HIGH)) interest = "high";
    else if (has(t, MEDIUM)) interest = "medium";
    else if (customerLines.length > 2) interest = "low";
  }
  const firstAsk = customerLines.find((l) => l.trim().split(/\s+/).length >= 4) ?? null;
  return { interest, callbackRequested, notInterested, objections, intent: firstAsk ? firstAsk.slice(0, 200) : null };
}
