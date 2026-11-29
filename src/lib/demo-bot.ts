/**
 * The website's instant "Talk to the bot" demo (works with no provider keys and no cost). A small,
 * deterministic receptionist per industry: it greets, answers from the demo business's FAQ (the same BM25
 * search the real agent uses), books by asking the industry's questions one at a time, hands over to a
 * person, handles emergencies for clinics, and replies in English or Hindi (Devanagari) to match the visitor.
 * Stateless on the server: the small conversation state travels with each request and is validated.
 * Pure and unit-tested. The live AI voice call on the same page uses Vapi instead.
 */
import { Bm25Index } from "./knowledge/bm25";
import { chunkSections } from "./knowledge/chunker";
import { toSections } from "./knowledge/loaders";
import { industryOf } from "./industries";
import { DEMO_PROFILES, type DemoIndustry, type DemoProfile } from "./demo-content";

export type DemoLang = "en" | "hi";
export type DemoIntent = "greeting" | "answer" | "unknown" | "booking" | "collecting" | "booked" | "human" | "bye" | "thanks" | "emergency" | "cancel" | "identity";
/** step = index of the booking question being asked; null = not booking. lang = the conversation's language so far. */
export type DemoState = { step: number | null; answers: Record<string, string>; lang?: DemoLang };
export type DemoTurn = { reply: string; state: DemoState; intent: DemoIntent; lang: DemoLang };

export const EMPTY_STATE: DemoState = { step: null, answers: {} };
const MIN_CONFIDENCE = 0.5;

// ------------------------------------------------------------------ language

const HINGLISH = /\b(kya|hai|hain|mujhe|muje|chahiye|kitna|kitni|kitne|kab|kaise|kaha|kahan|aap|karna|karni|hoga|hogi|mera|meri|batao|bataiye|nahi|nahin|haan|acha|accha|theek|mein|ke liye|wala|wali|sakte|milega|dikhana|ghar|paise|kharid\w*|bech\w*|kiraye|chahta|chahti|hoon|hu|karwana|karwani|lena|dena|kal|parso|subah|shaam)\b/gi;
const ENGLISH = /\b(the|is|are|what|how|i|want|my|you|your|please|do|does|can|would|like|need|have|in|for|and)\b/gi;

/** Devanagari, or two or more common Hinglish words → Hindi replies. */
export function detectLang(text: string): DemoLang {
  if (/[ऀ-ॿ]/.test(text)) return "hi";
  return (text.match(HINGLISH)?.length ?? 0) >= 2 ? "hi" : "en";
}

// ------------------------------------------------------------------ intents

const has = (re: RegExp, t: string) => re.test(t);
const GREETING = /^(hi+|hello|hey|hii|helo|namaste|namaskar|good (morning|afternoon|evening)|नमस्ते|नमस्कार|हेलो|hola)\b[\s!.,]*$/i;
const BYE = /^(ok(ay)?[, ]*)?(bye|goodbye|good bye|that'?s all|nothing else|see you|alvida|chalo bye|बाय|अलविदा)\b/i;
const THANKS = /^(ok(ay)?[, ]*)?(thanks?|thank you|thx|dhanyavaad|dhanyawad|shukriya|धन्यवाद|शुक्रिया)\b[\s!.]*$/i;
/** A clear request to book ("book a visit", "schedule", "appointment chahiye", "बुक करना है"). */
const BOOK_VERB = /\b(book|booking|schedule|reserve|fix an? (appointment|visit|slot)|send (a |someone|technician))\b|बुक|book kar|appointment (chahiye|lena|leni)|अपॉइंटमेंट (चाहिए|लेना)/i;
/** Something bookable, which counts as a booking request only when they say they want it. */
const BOOK_NOUN = /\b(appointment|site visit|visit|consultation|slot|strategy call|plumber|electrician|technician|service visit)\b|अपॉइंटमेंट/i;
const WANT = /\b(want|need|like|would like|looking for|chahiye|chahta|chahti|karna|karni|lena|leni|karwana)\b|चाहिए|चाहता|चाहती|करना|लेना/i;
const HUMAN = /\b(human|real person|person|representative|manager|executive|someone|team member|call me back|callback|call back|talk to (an? )?(agent|person))\b|insaan|kisi se baat|इंसान|किसी से बात/i;
const CANCEL = /^(cancel|stop|never ?mind|leave it|no thanks|rehne do|nahi chahiye|mat karo|रहने दो|नहीं चाहिए)\b/i;
const IDENTITY = /\b(who are you|are you (a )?(bot|robot|ai|human|real)|your name|tum kaun|aap kaun)\b|कौन हो|कौन हैं/i;
const QUESTION = /\?|^(what|which|how|when|where|why|who|is|are|do|does|can|kya|kitna|kitni|kitne|kab|kaise|kahan|kaun)\b|क्या|कितना|कितनी|कब|कैसे|कहाँ/i;
/** Clinic safety: the agent sends emergencies to emergency services first. */
const EMERGENCY = /\b(chest pain|heart attack|can'?t breathe|cannot breathe|difficulty breathing|breathless|heavy bleeding|bleeding a lot|unconscious|fainted|stroke|seizure|suicid\w*|kill myself|severe injury|accident|emergency|overdose)\b|saans nahi|seene (me|mein) dard|behosh|सीने में दर्द|सांस नहीं|बेहोश|इमरजेंसी/i;

// ------------------------------------------------------------------ knowledge (one cached index per industry)

type Item = { id: number; heading: string | null; text: string };
const indexes = new Map<DemoIndustry, Bm25Index<Item>>();
function indexFor(p: DemoProfile) {
  let idx = indexes.get(p.industry);
  if (!idx) {
    const chunks = chunkSections(toSections("md", p.faq, p.business));
    idx = new Bm25Index<Item>(chunks.map((c, i) => ({ id: i + 1, heading: c.heading ?? null, text: c.text })));
    indexes.set(p.industry, idx);
  }
  return idx;
}

/** Best FAQ answer for a question, or null when nothing matches well enough. */
export function searchDemo(industry: DemoIndustry, question: string): { heading: string | null; text: string; confidence: number } | null {
  const hit = indexFor(DEMO_PROFILES[industry]).search(question, 1)[0];
  if (!hit || hit.matched < MIN_CONFIDENCE) return null;
  return { heading: hit.item.heading, text: hit.item.text.replace(/\s+/g, " ").trim(), confidence: hit.matched };
}

// ------------------------------------------------------------------ replies

export function agentNameOf(industry: DemoIndustry) {
  return industryOf(industry).agentName;
}

export function greeting(industry: DemoIndustry, lang: DemoLang = "en") {
  const p = DEMO_PROFILES[industry];
  const name = agentNameOf(industry);
  if (lang === "hi") return gendered(`नमस्ते! ${p.business} में आपका स्वागत है, मैं ${name} बोल रही हूँ। मैं आपकी क्या मदद कर सकती हूँ?`, p.gender);
  return industryOf(industry).greeting.replace(/\{\{businessName\}\}/g, p.business).replace(/\{\{agentName\}\}/g, name);
}

const L = {
  en: {
    unknown: (booking: string) => `I don't have that detail in this demo. A live agent answers from your own documents, or passes the question to your team as a follow-up. Would you like to book a ${booking.toLowerCase()} instead?`,
    startBooking: (booking: string) => `Sure, I can book a ${booking.toLowerCase()} for you.`,
    booked: (booking: string, summary: string) => `Done! Your ${booking.toLowerCase()} request is noted: ${summary}. In the live product this is saved to the CRM, added to the calendar and the team gets a follow-up. Anything else I can help with?`,
    human: "Of course. I'll ask a team member to call you back, usually within a few hours. In the live product this creates a follow-up task with the call summary. Is there anything I can answer meanwhile?",
    bye: "Thank you for calling. Have a great day!",
    thanks: "You're welcome! Is there anything else I can help you with?",
    cancel: "No problem, I've cancelled that. What else can I help you with?",
    emergency: "This sounds like an emergency. Please call 112 or go to the nearest emergency room right now. Please don't wait for an appointment.",
    identity: (name: string, business: string) => `I'm ${name}, the AI voice assistant for ${business}. I answer questions, book appointments and pass messages to the team, any time of day.`,
    again: "Sorry, I didn't catch that.",
    then: "Now,",
    offer: (booking: string) => `Would you like me to book a ${booking.toLowerCase()}?`,
  },
  hi: {
    unknown: (booking: string) => `इस demo में यह जानकारी नहीं है। Live agent आपके अपने documents से जवाब देता है, या सवाल आपकी team को follow-up के लिए भेज देता है। क्या मैं आपके लिए ${booking} book कर दूँ?`,
    startBooking: (booking: string) => `ज़रूर, मैं आपके लिए ${booking} book कर देती हूँ।`,
    booked: (booking: string, summary: string) => `हो गया! आपकी ${booking} request note कर ली है: ${summary}। Live product में यह CRM में save होती है, calendar में जुड़ती है और team को follow-up मिलता है। और कुछ मदद चाहिए?`,
    human: "ज़रूर। मैं team के किसी सदस्य से आपको call back करवाती हूँ, आमतौर पर कुछ घंटों में। Live product में यह call summary के साथ एक follow-up task बनाता है। तब तक कुछ और पूछना है?",
    bye: "Call करने के लिए धन्यवाद। आपका दिन शुभ हो!",
    thanks: "आपका स्वागत है! और कुछ मदद कर सकती हूँ?",
    cancel: "कोई बात नहीं, मैंने उसे cancel कर दिया। और क्या मदद करूँ?",
    emergency: "यह emergency लग रही है। कृपया अभी 112 पर call करें या सबसे पास के emergency room में जाएँ। Appointment का इंतज़ार न करें।",
    identity: (name: string, business: string) => `मैं ${name} हूँ, ${business} की AI voice assistant। मैं सवालों के जवाब देती हूँ, appointment book करती हूँ और team तक message पहुँचाती हूँ, किसी भी समय।`,
    again: "माफ़ कीजिए, मैं समझ नहीं पाई।",
    then: "अब,",
    offer: (booking: string) => `क्या मैं आपके लिए ${booking} book कर दूँ?`,
  },
};

/** Hindi verb forms follow the agent's gender (देती/देता, पाई/पाया …). */
function gendered(text: string, gender: "f" | "m") {
  if (gender === "f") return text;
  return text
    .replace(/बोल रही हूँ/g, "बोल रहा हूँ")
    .replace(/(दे|करवा|कर|सक)ती हूँ/g, "$1ता हूँ")
    .replace(/समझ नहीं पाई/g, "समझ नहीं पाया")
    .replace(/की AI voice assistant/g, "का AI voice assistant");
}

const clip = (s: string, n = 120) => s.replace(/\s+/g, " ").trim().slice(0, n);

function ask(p: DemoProfile, step: number, lang: DemoLang) {
  const f = p.bookingFields[step];
  return lang === "hi" ? f.askHi : f.ask;
}

function summaryOf(p: DemoProfile, answers: Record<string, string>) {
  return p.bookingFields.filter((f) => answers[f.key]).map((f) => `${f.label}: ${answers[f.key]}`).join(" · ");
}

/** Keep only what this industry's booking asks for (the state comes from the browser). */
export function cleanState(industry: DemoIndustry, raw: unknown): DemoState {
  const p = DEMO_PROFILES[industry];
  const r = (raw && typeof raw === "object" ? raw : {}) as { step?: unknown; answers?: unknown };
  const step = typeof r.step === "number" && Number.isInteger(r.step) && r.step >= 0 && r.step < p.bookingFields.length ? r.step : null;
  const answers: Record<string, string> = {};
  const src = (r.answers && typeof r.answers === "object" ? r.answers : {}) as Record<string, unknown>;
  for (const f of p.bookingFields) if (typeof src[f.key] === "string" && src[f.key]) answers[f.key] = clip(String(src[f.key]));
  return { step, answers, ...(r && (r as { lang?: unknown }).lang === "hi" ? { lang: "hi" as const } : {}) };
}

/**
 * Auto language: Hindi when the message is Hindi/Hinglish; a short reply ("kal 5 baje", "Whitefield") keeps
 * the conversation's language; clear English switches back to English.
 */
export function chooseLang(text: string, previous?: DemoLang): DemoLang {
  if (detectLang(text) === "hi") return "hi";
  if (previous === "hi" && (text.match(ENGLISH)?.length ?? 0) < 2) return "hi";
  return "en";
}

/** One visitor message → the agent's reply and the next state. */
export function demoReply(industry: DemoIndustry, message: string, rawState: unknown, preferred?: DemoLang | "auto"): DemoTurn {
  const p = DEMO_PROFILES[industry];
  const ind = industryOf(industry);
  const name = ind.agentName;
  const text = message.replace(/\s+/g, " ").trim().slice(0, 300);
  const state = cleanState(industry, rawState);
  const lang: DemoLang = preferred === "en" || preferred === "hi" ? preferred : chooseLang(text, state.lang);
  const t = L[lang];
  const g = (s: string) => (lang === "hi" ? gendered(s, p.gender) : s);
  const turn = (reply: string, intent: DemoIntent, next: DemoState = state): DemoTurn => ({
    reply: g(reply), intent, lang,
    state: { step: next.step, answers: next.answers, ...(lang === "hi" ? { lang } : {}) },
  });

  if (!text) return turn(t.again, "unknown");
  if (industry === "healthcare" && has(EMERGENCY, text)) return turn(t.emergency, "emergency", EMPTY_STATE);
  if (has(BYE, text)) return turn(t.bye, "bye", EMPTY_STATE);

  // In the middle of a booking: the message answers the current question (unless it is a question itself).
  if (state.step !== null) {
    if (has(CANCEL, text)) return turn(t.cancel, "cancel", EMPTY_STATE);
    // "book karna hai" again is not an answer: ask the current question again.
    if (has(BOOK_VERB, text)) return turn(ask(p, state.step, lang), "collecting");
    const faq = has(QUESTION, text) ? searchDemo(industry, text) : null;
    if (faq) return turn(`${faq.text} ${t.then} ${ask(p, state.step, lang)}`, "answer");
    const answers = { ...state.answers, [p.bookingFields[state.step].key]: clip(text) };
    const next = state.step + 1;
    if (next < p.bookingFields.length) return turn(ask(p, next, lang), "collecting", { step: next, answers });
    return turn(t.booked(ind.bookingLabel, summaryOf(p, answers)), "booked", { step: null, answers });
  }

  if (has(GREETING, text)) return turn(greeting(industry, lang), "greeting");
  if (has(THANKS, text)) return turn(t.thanks, "thanks");
  if (has(IDENTITY, text)) return turn(t.identity(name, p.business), "identity");
  const wantsBooking = has(BOOK_VERB, text) || (has(BOOK_NOUN, text) && has(WANT, text) && !has(QUESTION, text));
  if (has(HUMAN, text) && !wantsBooking) return turn(t.human, "human");

  const faq = searchDemo(industry, text);
  if (wantsBooking) {
    // "Can I book a site visit?" gets its answer first, then the first booking question.
    const lead = faq && has(QUESTION, text) ? `${faq.text} ` : `${t.startBooking(ind.bookingLabel)} `;
    return turn(`${lead}${ask(p, 0, lang)}`, "booking", { step: 0, answers: {} });
  }
  // A question about something bookable ("consultation fee?") is answered, then booking is offered.
  if (faq) return turn(has(BOOK_NOUN, text) ? `${faq.text} ${t.offer(ind.bookingLabel)}` : faq.text, "answer");
  return turn(t.unknown(ind.bookingLabel), "unknown");
}
