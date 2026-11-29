import { ANSWER_STATUSES, AUTOMATION_EVENTS, FIELD_TYPES, LEAD_STATUSES } from "../intel/types";

/** OpenAPI 3.1 description of the MultiVoice REST API (served at /api/v1/openapi.json). */

const err = { $ref: "#/components/responses/Error" };
const id = (name: string, type: "string" | "integer" = "string") => ({ name, in: "path", required: true, schema: type === "string" ? { type, format: "uuid" } : { type } });
const page = [
  { name: "page", in: "query", schema: { type: "integer", minimum: 1, default: 1 } },
  { name: "pageSize", in: "query", schema: { type: "integer", minimum: 1, maximum: 100, default: 25 } },
];
const filters = [
  { name: "q", in: "query", schema: { type: "string" }, description: "Customer name, phone or call id" },
  { name: "from", in: "query", schema: { type: "string", format: "date" } },
  { name: "to", in: "query", schema: { type: "string", format: "date" } },
  { name: "agentId", in: "query", schema: { type: "integer" } },
  { name: "questionnaireId", in: "query", schema: { type: "string", format: "uuid" } },
  { name: "leadStatus", in: "query", schema: { type: "string", enum: [...LEAD_STATUSES] } },
  { name: "verification", in: "query", schema: { type: "string", enum: [...ANSWER_STATUSES] } },
  { name: "callIds", in: "query", schema: { type: "string" }, description: "Comma-separated call ids" },
  { name: "verifiedOnly", in: "query", schema: { type: "string", enum: ["1"] } },
];
const json = (schema: unknown) => ({ content: { "application/json": { schema } } });
const okList = (item: string) => ({ "200": { description: "Page of results", ...json({ type: "object", properties: { data: { type: "array", items: { $ref: `#/components/schemas/${item}` } }, page: { type: "integer" }, pageSize: { type: "integer" }, total: { type: "integer" }, pages: { type: "integer" } } }) }, "401": err, "402": err });
const okOne = (schema: unknown, code = "200") => ({ [code]: { description: "OK", ...json({ type: "object", properties: { data: schema } }) }, "401": err, "402": err, "403": err, "404": err, "422": err });

export const openapi = {
  openapi: "3.1.0",
  info: {
    title: "MultiVoice API",
    version: "1.0.0",
    description: "Conversation Intelligence & Data Automation. Authenticate with a workspace API token (Developers page): `Authorization: Bearer mv_…`. Errors: `{ error: { code, message, details? } }`. 402 = the workspace's trial or plan has ended.",
  },
  servers: [{ url: "/api/v1" }],
  security: [{ bearerAuth: [] }],
  components: {
    securitySchemes: { bearerAuth: { type: "http", scheme: "bearer", description: "mv_<prefix>_<secret> token (read or read+write)" } },
    responses: { Error: { description: "Error", ...json({ type: "object", properties: { error: { type: "object", properties: { code: { type: "string" }, message: { type: "string" }, details: {} }, required: ["code", "message"] } } }) } },
    schemas: {
      Field: {
        type: "object",
        required: ["key", "label", "prompt", "type"],
        properties: {
          key: { type: "string", pattern: "^[a-z][a-z0-9_]{0,39}$" }, label: { type: "string" }, prompt: { type: "string" }, type: { type: "string", enum: [...FIELD_TYPES] },
          required: { type: "boolean" }, options: { type: "array", items: { type: "string" } },
          validation: { type: "object", properties: { min: { type: "number" }, max: { type: "number" }, minLength: { type: "integer" }, maxLength: { type: "integer" }, pattern: { type: "string" }, futureOnly: { type: "boolean" } } },
          conditions: { type: "array", items: { type: "object", properties: { dependsOnKey: { type: "string" }, operator: { type: "string", enum: ["equals", "not_equals", "contains", "gt", "lt", "answered"] }, value: { type: ["string", "null"] } } } },
        },
      },
      Questionnaire: {
        type: "object",
        properties: {
          id: { type: "string", format: "uuid" }, name: { type: "string" }, description: { type: ["string", "null"] }, isTemplate: { type: "boolean" }, active: { type: "boolean" },
          fields: { type: "array", items: { $ref: "#/components/schemas/Field" } },
          scoring: { type: "object", properties: { rules: { type: "array", items: { type: "object" } }, thresholds: { type: "object", properties: { hot: { type: "integer" }, warm: { type: "integer" } } } } },
        },
      },
      Conversation: {
        type: "object",
        properties: {
          callId: { type: "integer" }, startedAt: { type: "string", format: "date-time" }, endedAt: { type: ["string", "null"] }, live: { type: "boolean" },
          contact: { type: ["object", "null"] }, agent: { type: ["object", "null"] }, questionnaire: { type: ["object", "null"] },
          leadStatus: { type: ["string", "null"], enum: [...LEAD_STATUSES, null] }, leadScore: { type: ["integer", "null"] },
          answers: { type: "object", additionalProperties: { type: "object", properties: { id: { type: "string" }, value: { type: "string" }, status: { type: "string", enum: [...ANSWER_STATUSES] }, confidence: { type: "number" } } } },
          verification: { type: "string", enum: ["verified", "partial", "unverified", "none"] },
        },
      },
      Export: { type: "object", properties: { id: { type: "string" }, status: { type: "string", enum: ["queued", "running", "done", "failed", "expired"] }, format: { type: "string" }, rowCount: { type: ["integer", "null"] }, downloadUrl: { type: ["string", "null"] } } },
      Integration: { type: "object", properties: { id: { type: "string" }, type: { type: "string", enum: ["n8n", "webhook", "google_sheets"] }, name: { type: "string" }, events: { type: "array", items: { type: "string", enum: [...AUTOMATION_EVENTS] } }, active: { type: "boolean" } } },
      Contact: {
        type: "object",
        properties: {
          id: { type: "integer" }, phone: { type: "string", description: "E.164" }, name: { type: ["string", "null"] }, email: { type: ["string", "null"] },
          company: { type: ["string", "null"] }, city: { type: ["string", "null"] }, status: { type: "string" }, tags: { type: "array", items: { type: "string" } },
          consent: { type: "boolean" }, consentAt: { type: ["string", "null"] }, nextCallAt: { type: ["string", "null"] }, agentId: { type: ["integer", "null"] },
          source: { type: "string" }, doNotCall: { type: "boolean" },
        },
      },
      ContactInput: {
        type: "object",
        required: ["phone"],
        properties: {
          phone: { type: "string", description: "Any format; stored as E.164 using the workspace's default country" },
          name: { type: "string" }, email: { type: "string", format: "email" }, company: { type: "string" }, city: { type: "string" }, notes: { type: "string" },
          tags: { type: "array", items: { type: "string" }, maxItems: 10 },
          consent: { type: "boolean", description: "true = the person agreed to AI calls (required before any call); false = withdrawn" },
          source: { type: "string", description: "e.g. n8n, website_form (default api)" }, agentId: { type: "integer" },
          fields: { type: "object", additionalProperties: { type: ["string", "number", "boolean"] }, description: "Lead details, e.g. budget, city" },
        },
      },
      CallRequest: {
        type: "object",
        properties: {
          contactId: { type: "integer" }, phone: { type: "string", description: "Instead of contactId (the contact must exist)" }, agentId: { type: "integer" },
          mode: { type: "string", enum: ["queue", "now"], default: "queue" }, at: { type: "string", format: "date-time", description: "queue only: not before this time" },
        },
      },
      CallResult: {
        type: "object",
        properties: {
          status: { type: "string", enum: ["started", "queued"] }, contactId: { type: "integer" }, callId: { type: "integer" }, provider: { type: "string" },
          nextCallAt: { type: "string", format: "date-time" }, warnings: { type: "array", items: { type: "string" } },
        },
      },
      Log: { type: "object", properties: { id: { type: "string" }, event: { type: "string" }, status: { type: "string" }, attempts: { type: "integer" }, responseCode: { type: ["integer", "null"] }, error: { type: ["string", "null"] }, createdAt: { type: "string" } } },
    },
  },
  paths: {
    "/questionnaires": {
      get: { summary: "List questionnaires", parameters: [...page, { name: "templates", in: "query", schema: { type: "string", enum: ["0", "1"] } }], responses: okList("Questionnaire") },
      post: { summary: "Create a questionnaire (Manager)", requestBody: { required: true, ...json({ $ref: "#/components/schemas/Questionnaire" }) }, responses: okOne({ $ref: "#/components/schemas/Questionnaire" }, "201") },
    },
    "/questionnaires/{id}": {
      parameters: [id("id")],
      get: { summary: "Get a questionnaire", responses: okOne({ $ref: "#/components/schemas/Questionnaire" }) },
      patch: { summary: "Update (fields = full ordered list; agentIds assigns)", requestBody: { required: true, ...json({ type: "object" }) }, responses: okOne({ $ref: "#/components/schemas/Questionnaire" }) },
      delete: { summary: "Soft-delete", responses: okOne({ type: "object" }) },
    },
    "/conversations": { get: { summary: "List conversations with current answers", parameters: [...filters, ...page], responses: okList("Conversation") } },
    "/conversations/{id}": { parameters: [id("id", "integer")], get: { summary: "Conversation detail (analysis, answers, transcript, live events)", parameters: [{ name: "history", in: "query", schema: { type: "string", enum: ["1"] } }], responses: okOne({ type: "object" }) } },
    "/conversations/{id}/answers": { parameters: [id("id", "integer")], get: { summary: "Current answers (history=1 adds superseded versions)", responses: okOne({ type: "object" }) } },
    "/conversations/{id}/verify": { parameters: [id("id", "integer")], post: { summary: "Verify all current answers (signed-in Manager)", responses: okOne({ type: "object", properties: { verified: { type: "integer" } } }) } },
    "/answers/{id}": {
      parameters: [id("id")],
      patch: { summary: "Correct / verify one answer (new version; history kept)", requestBody: { required: true, ...json({ type: "object", properties: { value: { type: "string" }, status: { type: "string", enum: [...ANSWER_STATUSES] }, note: { type: "string" } } }) }, responses: okOne({ type: "object" }) },
    },
    "/exports": {
      get: { summary: "List exports", parameters: page, responses: okList("Export") },
      post: { summary: "Queue an export (signed-in Manager)", requestBody: { required: true, ...json({ type: "object", properties: { format: { type: "string", enum: ["xlsx", "csv"] }, report: { type: "string", enum: ["records", "qa"] }, filters: { type: "object" } } }) }, responses: okOne({ $ref: "#/components/schemas/Export" }, "202") },
    },
    "/exports/{id}": { parameters: [id("id")], get: { summary: "Export status", responses: okOne({ $ref: "#/components/schemas/Export" }) } },
    "/exports/{id}/download": { parameters: [id("id")], get: { summary: "Download the file (while not expired)", responses: { "200": { description: "XLSX or CSV file" }, "401": err, "404": err } } },
    "/integrations": { get: { summary: "List integrations (secrets masked)", responses: okList("Integration") } },
    "/integrations/google/connect": { post: { summary: "Start Google OAuth or validate a service-account sheet (Admin)", requestBody: { ...json({ type: "object", properties: { auth: { type: "string", enum: ["service_account", "oauth"] }, spreadsheet: { type: "string" }, integrationId: { type: "string" } } }) }, responses: okOne({ type: "object" }) } },
    "/integrations/n8n/configure": { post: { summary: "Create / update an n8n webhook (Admin). The secret is returned once.", requestBody: { required: true, ...json({ type: "object", required: ["url", "events"], properties: { id: { type: "string" }, name: { type: "string" }, url: { type: "string", format: "uri" }, events: { type: "array", items: { type: "string", enum: [...AUTOMATION_EVENTS] } }, mapping: { type: ["object", "null"] }, active: { type: "boolean" }, rotateSecret: { type: "boolean" } } }) }, responses: okOne({ type: "object" }, "201") } },
    "/integrations/logs": { get: { summary: "Delivery log", parameters: [...page, { name: "integrationId", in: "query", schema: { type: "string" } }, { name: "status", in: "query", schema: { type: "string" } }, { name: "event", in: "query", schema: { type: "string" } }], responses: okList("Log") } },
    "/contacts": {
      post: { summary: "Create or update a contact by phone (read+write token). 201 created, 200 updated.", requestBody: { required: true, ...json({ $ref: "#/components/schemas/ContactInput" }) }, responses: okOne({ $ref: "#/components/schemas/Contact" }, "201") },
    },
    "/contacts/{id}/callback": {
      parameters: [id("id", "integer")],
      post: { summary: "Schedule a callback (needs consent; inside calling hours)", requestBody: { required: true, ...json({ type: "object", required: ["at"], properties: { at: { type: "string", format: "date-time" }, note: { type: "string" }, agentId: { type: "integer" } } }) }, responses: { ...okOne({ type: "object", properties: { status: { const: "scheduled" }, contactId: { type: "integer" }, taskId: { type: "integer" }, nextCallAt: { type: "string" } } }, "201"), "409": err } },
    },
    "/calls": {
      post: {
        summary: "Start or queue an outbound call. Same rules as the dialer: plan, consent, Do-Not-Call, calling hours, budget, line limit. 409 call_refused with details.reason = no_consent | do_not_call | status_excluded | max_attempts | no_provider | budget | outbound_off | outside_hours | provider_error | not_allowed.",
        requestBody: { required: true, ...json({ $ref: "#/components/schemas/CallRequest" }) },
        responses: { ...okOne({ $ref: "#/components/schemas/CallResult" }, "201"), "202": { description: "Queued", ...json({ type: "object", properties: { data: { $ref: "#/components/schemas/CallResult" } } }) }, "409": err },
      },
    },
    "/conversation-intelligence/overview": { get: { summary: "KPIs and activity", parameters: [{ name: "days", in: "query", schema: { type: "integer", enum: [7, 30, 90] } }], responses: okOne({ type: "object" }) } },
    "/conversation-intelligence/analytics": { get: { summary: "Score distribution, per-question and per-agent results", parameters: [{ name: "days", in: "query", schema: { type: "integer", enum: [7, 30, 90] } }], responses: okOne({ type: "object" }) } },
  },
} as const;
