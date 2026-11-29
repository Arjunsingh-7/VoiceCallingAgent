# MultiVoice — master plan: what exists, what is missing, what comes next

This answers the "Project Master Context" (modules A–N, 12 phases). Rule followed: inspect first, reuse what
works, build incrementally. Status as of 30 Nov 2026 (round 5: Connections hub with 6 AI providers, telephony numbers, Sarvam voice bridge, n8n inbound API, dark/light glass theme, motion landing page).

## 1. Current architecture (one Next.js app, modular inside)

| Master-context service | Where it lives today | Status |
|---|---|---|
| Frontend dashboard | `src/app/app/**` (Next.js App Router, Tailwind, Recharts, TanStack Table) | ✅ |
| Backend API | Route handlers `src/app/api/**`, REST `src/app/api/v1/**` (OpenAPI at `/api/v1/openapi.json`) | ✅ |
| Auth & workspaces | `src/lib/auth/*`, `Organization` + `forOrg()` tenant isolation, roles | ✅ one workspace per login |
| AI agent engine | Vapi assistants built from `src/lib/agent-config.ts` (prompt, voice, STT, turn-taking) | ✅ via Vapi |
| Telephony gateway | `/app/numbers`: Twilio, Vonage, Telnyx, SIP trunk (Plivo / Exotel / Tata Smartflo), free Vapi number — all through Vapi (`src/lib/telephony/*`); Dograh as backup | ✅ (Smartflo click-to-call API adapter still pending) |
| Inbound controller | `/api/hooks/<org>/vapi` (assistant-request → agent by number) | ✅ |
| Outbound controller | `src/lib/dialer.ts` (consent, DNC, hours, retries, budget) | ✅ single + automatic |
| Call orchestrator / concurrency | Dialer `maxConcurrent`, provider failover (`src/lib/providers/*`) | ⚠️ per-workspace limit only; no global queue |
| Speech processing | Inside Vapi (Deepgram, ElevenLabs/Azure/Cartesia/Vapi voices) | ✅ via provider |
| Conversation Intelligence | `src/lib/intel/*` (record_answer tool, validation, post-call verification, scoring) | ✅ |
| CRM | Contacts, calls, follow-ups, appointments, CRM overview, Leads | ✅ (pipeline board pending) |
| Campaigns | Dialer + contacts with consent; per-agent outbound | ⚠️ no Campaign entity yet |
| Recording & transcript | `Call.recordingUrl` (provider storage) via authorised proxy; transcripts in `CallMessage` | ⚠️ not copied to own S3 |
| Automation | Event outbox, n8n/webhooks (signed, retried), Google Sheets, REST API + tokens | ✅ |
| Analytics | `/app/analytics`, Overview KPIs, Intelligence overview | ✅ |
| Export | Background XLSX/CSV jobs | ✅ |
| Billing & usage | 14-day trial, Razorpay + Stripe, plan limits | ⚠️ no usage records / metered limits |

Database: PostgreSQL + Prisma (single source of truth). Master-context tables map as follows — `workspaces`=`Organization`,
`users`/`workspace_members`=`User` (one workspace per user), `agents`(+configuration)=`Agent`, `phone_numbers`=fields on
`Agent` (dedicated table pending), `contacts`=`Contact`, `leads`=`Contact` + `CallAnalysis`, `calls`, `call_events`,
`call_transcripts`=`CallMessage`, `call_recordings`=`Call.recordingUrl`, `questionnaires*`, `extracted_answers`,
`call_summaries`+`lead_scores`=`CallAnalysis`, `follow_ups`=`Task`, `appointments`, `integrations`, `automation_logs`,
`export_jobs`, `subscriptions`=billing fields on `Organization` + `BillingEvent`, `audit_logs`=`AuditLog`.
`phone_numbers`=`PhoneNumber` (added 30 Nov). Missing: `campaigns`, `campaign_contacts`, `usage_records`.

## 2. Gaps by module

- **A Dashboard** — done (KPIs with period comparison, activity chart, live monitor, agent & campaign performance, recent calls).
- **B Agents** — missing fields: description, purpose, inbound/outbound/both, temperature, greeting override, fallback
  instructions, max call duration, business hours per agent; "test before activation" exists (Test Call: connected,
  draft and quick modes).
- **C Inbound** — missing: business-hours routing per number, missed-call handling (auto follow-up / SMS), explicit
  language/intent detection fields.
- **D Outbound** — missing: Campaign entity (name, agent, caller ID, schedule, timezone, priority, retry policy,
  concurrency, pause/resume, report), field mapping on import, Excel (.xlsx) contact import.
- **E Multi-call engine** — missing: global call queue with priorities, per-provider channel limits, capacity view.
- **F CRM** — missing: Kanban pipeline, duplicate merge tool, custom tags/categories management.
- **I Recordings** — missing: copy recordings to S3-compatible storage with retention; speaker-labelled waveform
  timeline (player + transcript exist).
- **J Leads** — missing categories "Converted" and "New/Contacted" on the lead record (contact status covers them).
- **K n8n** — ✅ done 30 Nov: `call.started`, `call.failed`, `answer.extracted`, `answer.verified` added (old names still sent), incoming API `POST /api/v1/contacts`, `/calls`, `/contacts/:id/callback`. Earlier note — event names differed: we emit `conversation.answer.extracted` / `conversation.verified`; master context
  wants `answer.extracted` / `answer.verified` plus `call.started`, `call.failed`. Plan: add the new names as aliases
  (both delivered) so existing workflows keep working.
- **N Settings** — missing: workspace switcher (multiple workspaces per user), security settings page, audit-log viewer,
  usage page.

## 3. Phased roadmap (next steps)

| Phase | Scope | Needs from you |
|---|---|---|
| 1 | Campaign entity + campaign reports + pause/resume + caller ID + xlsx import with field mapping | — |
| 2 | Agent configuration v2 (purpose, direction, business hours, duration limits, fallback, temperature) | — |
| 3 | Telephony provider abstraction + **Tata Smartflo** adapter (click-to-call API, inbound webhook, recordings) | Smartflo API access & docs |
| 4 | Call queue + concurrency manager (per provider channels, priorities, capacity dashboard) | Channel counts per provider |
| 5 | Recordings to S3-compatible storage (R2/S3) + retention + speaker timeline | Storage bucket & keys |
| 6 | Event aliases (`call.started`, `call.failed`, `answer.*`) + incoming n8n actions (create lead, schedule call, start campaign) | — |
| 7 | CRM pipeline board, duplicate merge, tags management | — |
| 8 | Usage records (minutes, calls, AI cost) + plan usage limits + usage page | Plan minute allowances |
| 9 | Team: multiple workspaces per user + workspace switcher, security page, audit-log viewer | — |
| 10 | Production: Docker image, Sentry, structured logs, backups, load test of the dialer + webhooks | Hosting choice (Vercel vs VPS) |

## 4. Stack decisions (kept on purpose)

- Next.js + Prisma instead of a separate NestJS + Drizzle service: one codebase, already tested; Prisma is the single ORM.
- Postgres outbox/job tables instead of Redis + BullMQ while volume is small; a Redis worker can be added in phase 4/10
  without changing the event contracts.
- Live views poll every 2–4 s (WebSockets do not stay open on serverless hosting); move to a WebSocket/SSE service only
  if the app moves to a VPS.
