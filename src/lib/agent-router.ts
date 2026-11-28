import { INDUSTRIES, INDUSTRY_META, type IndustryKey } from "./industries";

const INDUSTRY_TERMS: Record<Exclude<IndustryKey, "GENERAL">, string[]> = {
  REAL_ESTATE: ["2bhk", "3bhk", "flat", "apartment", "villa", "plot", "property", "rera", "carpet", "site visit", "home loan", "rent", "buy", "ghar", "makan", "sqft", "budget", "locality"],
  TRAVEL: ["travel", "trip", "tour", "holiday", "package", "flight", "hotel", "resort", "visa", "itinerary", "honeymoon", "airport", "ticket", "goa", "dubai", "bali", "kashmir"],
  DOCTOR: ["doctor", "clinic", "appointment", "hospital", "consultation", "patient", "fever", "bukhar", "skin", "dental", "cardiologist", "checkup", "prescription", "emergency", "medicine", "fees"],
  HOUSEHOLD: ["ac", "plumber", "plumbing", "electrician", "carpenter", "cleaning", "fridge", "washing", "appliance", "leak", "pipe", "wiring", "inverter", "fan", "repair", "ghar"],
  FIELD_SERVICE: ["field", "engineer", "amc", "maintenance", "generator", "ups", "factory", "machine", "warehouse", "sla", "dispatch", "inspection", "breakdown", "solar", "elevator"],
  MARKETING: ["marketing", "seo", "ads", "google ads", "meta ads", "facebook", "instagram", "reels", "leads", "brand", "d2c", "roi", "retainer", "agency", "campaign", "discovery"],
};

export type IntentResult = {
  industry: IndustryKey;
  confidence: number;
  engine: "python-ml" | "built-in";
};

/**
 * Classify a caller's utterance into one of the 6 specialized industry agents.
 * Uses the Render Python ML classifier (AI_ENGINE_URL) when configured, with automatic built-in fallback.
 */
export async function classifyCallerIntent(text: string): Promise<IntentResult> {
  const engineUrl = process.env.AI_ENGINE_URL?.trim().replace(/\/$/, "");
  if (engineUrl) {
    try {
      const res = await fetch(`${engineUrl}/classify`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ text }),
        signal: AbortSignal.timeout(2_500),
      });
      if (res.ok) {
        const j = (await res.json()) as { industry?: string; confidence?: number };
        if (j.industry && (INDUSTRIES as readonly string[]).includes(j.industry)) {
          return { industry: j.industry as IndustryKey, confidence: j.confidence ?? 0.8, engine: "python-ml" };
        }
      }
    } catch {
      /* fallback to built-in classifier if Python service is sleeping or unreachable */
    }
  }

  const lower = text.toLowerCase();
  let best: IndustryKey = "GENERAL";
  let bestScore = 0;

  for (const ind of Object.keys(INDUSTRY_TERMS) as Exclude<IndustryKey, "GENERAL">[]) {
    let hits = 0;
    for (const term of INDUSTRY_TERMS[ind]) {
      if (lower.includes(term)) hits += term.includes(" ") ? 2 : 1;
    }
    if (hits > bestScore) {
      bestScore = hits;
      best = ind;
    }
  }

  const confidence = bestScore === 0 ? 0.35 : Math.min(0.98, 0.55 + bestScore * 0.14);
  return { industry: best, confidence: Number(confidence.toFixed(2)), engine: "built-in" };
}

export function agentLabel(industry: IndustryKey) {
  return INDUSTRY_META[industry].label;
}
