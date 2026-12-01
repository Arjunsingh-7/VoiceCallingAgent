/**
 * Pure builder for Raya `tools.llm_tools` (docs.getraya.app/voice-agents/llm-tools).
 * Every {{param}} in payload_template matches a key in parameters.properties (flat 1-level schema).
 */

type RayaProp = { type: "string" | "boolean" | "integer" | "number"; description: string };

export type RayaLlmTool = {
  type: "function";
  function: {
    name: string;
    description: string;
    parameters: {
      type: "object";
      properties: Record<string, RayaProp>;
      required?: string[];
    };
  };
  api_details: {
    method: "POST";
    url: string;
    header: Record<string, string>;
    payload_template: Record<string, string>;
    speak_hold_message: boolean;
    cache_within_call: boolean;
  };
};

type ToolSpec = {
  name: string;
  description: string;
  properties: Record<string, RayaProp>;
  required?: string[];
  speakHold: boolean;
  cache: boolean;
};

const SPECS: ToolSpec[] = [
  {
    name: "search_knowledge",
    description: "Search the uploaded business documents (FAQs, PDFs, prices, policies, listings). Call this for every business question before answering.",
    properties: { question: { type: "string", description: "The caller's question in a few words" } },
    required: ["question"],
    speakHold: false,
    cache: true,
  },
  {
    name: "save_contact_details",
    description: "Save details the caller shared (name, email, company, city, notes, budget/requirements).",
    properties: {
      name: { type: "string", description: "Caller's full name" },
      email: { type: "string", description: "Caller's email address" },
      company: { type: "string", description: "Company name if mentioned" },
      city: { type: "string", description: "City or preferred location" },
      notes: { type: "string", description: "Short summary of requirements, budget, property type, or timeline" },
    },
    speakHold: false,
    cache: false,
  },
  {
    name: "book_appointment",
    description: "Book a fixed appointment or site visit once the caller agreed on a date and time. Read back the 'when' returned.",
    properties: {
      date: { type: "string", description: "YYYY-MM-DD" },
      time: { type: "string", description: "HH:MM in 24-hour format" },
      notes: { type: "string", description: "What the visit or appointment is for" },
    },
    required: ["date", "time"],
    speakHold: true,
    cache: false,
  },
  {
    name: "book_consultation",
    description: "Save a free consultation / qualified lead when the caller says yes to speaking with the team. Read back the confirmation returned.",
    properties: {
      name: { type: "string", description: "Caller's full name" },
      phone: { type: "string", description: "10-digit mobile or +E.164 if different from caller ID" },
      date: { type: "string", description: "Optional preferred date YYYY-MM-DD" },
      time: { type: "string", description: "Optional preferred time HH:MM 24-hour" },
      topic: { type: "string", description: "What they want to consult about (project, budget, plan)" },
    },
    required: ["name"],
    speakHold: true,
    cache: false,
  },
  {
    name: "schedule_callback",
    description: "Schedule a callback when the caller asks to be called later.",
    properties: {
      date: { type: "string", description: "YYYY-MM-DD" },
      time: { type: "string", description: "Optional HH:MM 24-hour" },
      notes: { type: "string", description: "Reason for callback" },
    },
    required: ["date"],
    speakHold: false,
    cache: false,
  },
  {
    name: "create_follow_up",
    description: "Create a follow-up task when a business question is not in the knowledge base or the caller asks for a person.",
    properties: {
      question: { type: "string", description: "Exact unanswered question or request" },
      notes: { type: "string", description: "Any extra context" },
    },
    required: ["question"],
    speakHold: false,
    cache: false,
  },
  {
    name: "mark_do_not_call",
    description: "Mark the contact as Do Not Call if they ask not to be called again.",
    properties: { reason: { type: "string", description: "Short reason" } },
    speakHold: false,
    cache: false,
  },
  {
    name: "record_outcome",
    description: "Record the final call outcome before ending (INTERESTED, NOT_INTERESTED, COMPLETED).",
    properties: {
      outcome: { type: "string", description: "INTERESTED, NOT_INTERESTED, or COMPLETED" },
      summary: { type: "string", description: "One or two sentence summary of the call" },
    },
    required: ["outcome"],
    speakHold: false,
    cache: false,
  },
];

export const RAYA_TOOL_NAMES = new Set(SPECS.map((s) => s.name));

export function buildRayaTools(baseToolUrl: string, secret: string): RayaLlmTool[] {
  const base = baseToolUrl.replace(/\/$/, "");
  return SPECS.map((spec) => {
    const payload: Record<string, string> = {};
    for (const key of Object.keys(spec.properties)) {
      payload[key] = `{{${key}}}`;
    }
    return {
      type: "function",
      function: {
        name: spec.name,
        description: spec.description,
        parameters: {
          type: "object",
          properties: spec.properties,
          ...(spec.required ? { required: spec.required } : {}),
        },
      },
      api_details: {
        method: "POST",
        url: `${base}/${spec.name}`,
        header: {
          Authorization: `Bearer ${secret}`,
          "Content-Type": "application/json",
        },
        payload_template: payload,
        speak_hold_message: spec.speakHold,
        cache_within_call: spec.cache,
      },
    };
  });
}

/** Merge MultiVoice tools into any existing custom tools on the Raya agent without duplicating names. */
export function mergeRayaTools(existing: unknown, ours: RayaLlmTool[]): unknown[] {
  const prev = Array.isArray(existing) ? existing : [];
  const kept = prev.filter((t) => {
    const name = (t as { function?: { name?: string } })?.function?.name;
    return typeof name === "string" && !RAYA_TOOL_NAMES.has(name);
  });
  return [...kept, ...ours];
}
