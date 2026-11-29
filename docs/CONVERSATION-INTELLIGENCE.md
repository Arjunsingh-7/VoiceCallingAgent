# Conversation Intelligence & Data Automation — design

## 1. Existing repository (what is reused)

| Area | Existing | Decision |
|---|---|---|
| Framework | Next.js 15 App Router, React 19, TypeScript, Tailwind 4 | Reused. REST API as Next.js route handlers under `/api/v1` (no separate NestJS service). |
| Database | PostgreSQL (Supabase) + **Prisma** with migrations | Reused (no Drizzle: two ORMs on one schema would conflict). New tables use UUID keys. |
| Tenancy | `Organization` + `forOrg(orgId)` Prisma extension adds `organizationId` to every query | Every new table has `organizationId` and is in `TENANT_MODELS`. |
| Auth | Session JWT cookie, roles (Owner/Admin, Manager, Agent, Viewer), `requireUser()` | Reused for pages and the API; plus workspace **API tokens** (hashed) for n8n / scripts. |
| Calls | `Call`, `CallMessage` (transcript), `Call.recordingUrl`, Vapi + Dograh webhooks, tools | Reused — no duplicate `calls` / `call_transcripts` / `call_recordings` tables. |
| Jobs | Vercel Cron → `/api/dialer/tick` | Postgres outbox/job tables (`AutomationLog`, `ExportJob`) processed right after the request (`after()`) and by `/api/jobs/tick` (cron) — no Redis/BullMQ. |
| Real time | Polling (`AutoRefresh`) | Live tracking polls a JSON endpoint every 2 s (WebSockets do not stay open on serverless hosting). |
| Secrets | AES-256-GCM `encrypt()/decrypt()` (`src/lib/crypto.ts`) | Integration credentials and webhook secrets stored encrypted; never returned to the browser. |
| UI | Design tokens in `globals.css`, `Card`, `Badge`, `PageTitle`, Recharts | Reused; TanStack Table for the data grid. |

## 2. Folder structure

```
prisma/migrations/20261130000000_conversation_intelligence/   tables + trial start
src/lib/billing/        plans.ts (pure), entitlement.ts, razorpay.ts, stripe.ts
src/lib/intel/          types.ts, questionnaire.ts, validate.ts, conditions.ts, scoring.ts, prompt.ts,
                        answers.ts (live + manual edits, history), analyze.ts (post-call), templates.ts
src/lib/intel-admin/    questionnaires.ts (CRUD used by UI + REST API)
src/lib/automation/     events.ts (outbox), deliver.ts (webhook / Sheets delivery, retries), safe-url.ts
src/lib/integrations/   google-sheets.ts (service account + OAuth), webhook.ts (signing), store.ts (CRUD)
src/lib/exports/        rows.ts (shared query), xlsx.ts / csv.ts (ExcelJS), jobs.ts
src/lib/api/            auth.ts (session or token), errors.ts, pagination.ts, openapi.ts
src/app/api/v1/…        REST API (see §4)
src/app/api/jobs/tick   cron: automation queue, exports, retention
src/app/api/billing/…   Razorpay + Stripe checkout and signed webhooks
src/app/app/intelligence/…  overview, questionnaires (builder), conversations (data + live), exports, integrations
src/app/app/billing, src/app/app/developers, src/app/(site)/pricing
```

## 3. Data model

```mermaid
erDiagram
  Organization ||--o{ Questionnaire : has
  Questionnaire ||--o{ QuestionnaireField : "questions"
  QuestionnaireField ||--o{ QuestionCondition : "asked when"
  QuestionnaireField ||--o{ QuestionCondition : "depends on"
  Questionnaire ||--o{ Agent : "assigned to"
  Agent ||--o{ Call : takes
  Call ||--o{ CallMessage : transcript
  Call ||--o{ CallEvent : "live events"
  Call ||--o| CallAnalysis : "summary + lead score"
  Call ||--o{ ExtractedAnswer : answers
  QuestionnaireField ||--o{ ExtractedAnswer : "answers to"
  Contact ||--o{ ExtractedAnswer : about
  Organization ||--o{ ExportJob : exports
  Organization ||--o{ Integration : "n8n / Sheets"
  Integration ||--o{ AutomationLog : "deliveries"
  Organization ||--o{ ApiToken : tokens
```

Spec table → implementation: `calls`=`Call`, `call_transcripts`=`CallMessage` (+ live lines in `CallEvent`),
`call_recordings`=`Call.recordingUrl` (served through `/api/recordings/:id`), `lead_scores`+`call_summaries`=`CallAnalysis`
(score, reasons, summary, intent …), the rest one-to-one. Answers are never overwritten: a correction creates a
new `ExtractedAnswer` and sets `supersededAt/supersededById` on the old one.

## 4. REST API (`/api/v1`, JSON, errors as `{ "error": { "code", "message", "details"? } }`)

| Method | Path | Notes |
|---|---|---|
| GET/POST | /questionnaires | list (paginated) / create (with fields) |
| GET/PATCH/DELETE | /questionnaires/:id | delete = soft delete |
| GET | /conversations | filters: q, from, to, agentId, questionnaireId, leadStatus, verification; `page`, `pageSize` |
| GET | /conversations/:id | call + analysis + current answers + transcript |
| GET | /conversations/:id/answers | includes history with `?history=1` |
| POST | /conversations/:id/verify | verify all current answers |
| PATCH | /answers/:id | correct / verify one answer (creates a new version) |
| POST/GET | /exports | queue an export / list |
| GET | /exports/:id, /exports/:id/download | download only for the workspace, while not expired |
| GET | /integrations | secrets masked |
| POST | /integrations/google/connect | returns the Google consent URL (OAuth) or validates a service-account sheet |
| POST | /integrations/n8n/configure | create / update webhook integration |
| GET | /integrations/logs | delivery log |
| GET | /conversation-intelligence/overview, /conversation-intelligence/analytics | KPIs, charts |
| GET | /openapi.json | OpenAPI 3.1 description |

Auth: session cookie (same-origin check on changes) **or** `Authorization: Bearer mv_…` workspace token
(read / write scopes). Role checks match the portal (Managers write questionnaires, Admins integrations).

## 5. Processing

```
Phone → Twilio → Vapi (STT → LLM with the questionnaire in its instructions → TTS)
  during the call: agent calls tool record_answer(field_key, answer, value, confidence)
     → validate type → ExtractedAnswer (extracted | needs_clarification) → CallEvent → emit conversation.answer.extracted
  Vapi "transcript" messages → CallEvent (live transcript)
end-of-call-report → transcript saved → analyzeCall():
     verify each live answer against the customer's own words (no evidence → not verified, never invented)
     fill unanswered fields only from evidence in the transcript (Vapi structured data / optional LLM, evidence-checked)
     intent, interest, objections, follow-up / appointment needs → explainable lead score → CallAnalysis
     emit call.completed, conversation.verified, lead.qualified, lead.followup_required
AutomationLog (outbox) → deliver: n8n/webhook (HMAC-signed, retries with back-off) / Google Sheets (upsert by Call ID)
Exports: POST /exports → ExportJob queued → built in background (ExcelJS / CSV) → stored 24 h → authorized download
```

## 6. Subscriptions

14-day trial with every feature at sign-up (`Organization.trialEndsAt`), then Starter ₹1,999 / Growth ₹4,999 /
Pro ₹9,999 per month (yearly = 10 months). Pay with **Razorpay** (India: UPI, cards, netbanking) or **Stripe**
(international cards). Signed webhooks keep the status current; an expired workspace keeps its data but agents,
the dialer and integrations stop until it pays. The platform owner's workspace is complimentary.

## 7. Milestones

1. Schema, plans/trial, contracts (this document) — done first.
2. Engine: questionnaires in the prompt, `record_answer` tool, validation, live events, post-call analysis, scoring.
3. Automation: outbox delivery, n8n/webhooks, Google Sheets (service account + OAuth), exports, cron, retention.
4. Billing: Razorpay + Stripe checkout and webhooks, billing page, pricing page, plan limits.
5. Dashboard + REST API: overview, question builder, data table, live tracking, exports, integrations, tokens, OpenAPI.
6. Integration, tests (unit + real-database), build, browser checks, docs.

## 8. Internal contracts (function signatures shared between modules)

```ts
// src/lib/intel/questionnaire.ts
loadQuestionnaire(db: TenantDb, id: string): Promise<QuestionnaireDef | null>
questionnaireForAgent(db: TenantDb, agentId: number | null): Promise<QuestionnaireDef | null>
// src/lib/intel/validate.ts (pure)
validateAnswer(field: FieldDef, raw: string, opts?: { now?: Date; timezone?: string; defaultCountry?: string }):
  { ok: true; value: unknown; display: string } | { ok: false; reason: string }
// src/lib/intel/answers.ts
currentAnswers(db: TenantDb, callId: number): Promise<ExtractedAnswer[]>          // not superseded, latest per field
editAnswer(org: { id: number; db: TenantDb }, answerId: string, userId: number,
           input: { value?: string; status?: AnswerStatus; note?: string }): Promise<ExtractedAnswer>
verifyConversation(org: { id: number; db: TenantDb }, callId: number, userId: number): Promise<{ verified: number }>
// src/lib/intel/analyze.ts
analyzeCall(org: Org, callId: number): Promise<void>                                // idempotent
// src/lib/automation/events.ts (exists)
emitEvent(org: { id; db }, event: AutomationEvent, payload: Record<string, unknown>, idempotencyKey: string): Promise<number>
// src/lib/automation/deliver.ts
kickAutomation(): void                     // schedule processing after the response (next/server after())
processAutomationQueue(limit?: number): Promise<{ processed: number }>
// src/lib/integrations/store.ts
listIntegrations(db: TenantDb): Promise<IntegrationView[]>                          // secrets masked
saveWebhookIntegration(org, input: { id?: string; name: string; url: string; events: AutomationEvent[];
  mapping?: Record<string, string> | null; active: boolean; rotateSecret?: boolean }): Promise<{ id: string; secret?: string }>
saveSheetsIntegration(org, input: { id?: string; name: string; auth: "service_account" | "oauth"; spreadsheetId: string;
  worksheet: string; columns: string[]; events: AutomationEvent[]; active: boolean }): Promise<{ id: string }>
testIntegration(org, id: string): Promise<{ ok: boolean; message: string }>
deleteIntegration(org, id: string): Promise<void>
listWorksheets(org, input: { integrationId?: string; spreadsheetId: string; auth: "service_account" | "oauth" }): Promise<string[]>
googleServiceAccountEmail(): string | null;  googleOAuthConfigured(): boolean
integrationHealth(db: TenantDb, id: string): Promise<{ success24h: number; failed24h: number; lastSuccessAt: Date | null; lastError: string | null }>
// src/lib/exports/jobs.ts
createExportJob(org, userId: number, input: { format: "xlsx" | "csv"; report: "records" | "qa"; filters: ConversationFilters }): Promise<{ id: string }>
readExportFile(db: TenantDb, id: string): Promise<{ fileName: string; contentType: string; data: Buffer } | null>
runPendingExports(limit?: number): Promise<number>
// src/lib/exports/rows.ts
exportRows(db: TenantDb, filters: ConversationFilters, opts?: { limit?: number }): Promise<{ columns: { key: string; label: string }[]; rows: Record<string, unknown>[] }>
// src/lib/billing/entitlement.ts (exists)
orgEntitlement(orgId) / requireEntitlement(orgId, feature?)
```
