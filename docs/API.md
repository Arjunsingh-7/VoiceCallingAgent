# MultiVoice REST API (`/api/v1`)

Machine-readable description: `GET /api/v1/openapi.json` (OpenAPI 3.1 — import into Postman or n8n).

## Authentication

| Who | How |
|---|---|
| Scripts, n8n, your CRM | Workspace API token from **Admin → API & tokens**: `Authorization: Bearer mv_<prefix>_<secret>`. Tokens are shown once; only a SHA-256 hash is stored. Scopes: `read` (GET) and `write`. A token acts with Manager rights (never Owner/Admin). |
| The dashboard | The signed-in session cookie. Requests that change data must be same-origin. |

Every request is limited to the token's / user's own workspace. 120 requests per minute per token or user.
Verifying / correcting answers and requesting exports record **who** did it, so they need a signed-in person
(tokens get `400`). Integrations endpoints need the Growth or Pro plan.

## Errors

```json
{ "error": { "code": "validation_failed", "message": "Some fields are invalid.", "details": [{ "path": "fields.0.key", "message": "…" }] } }
```

| Status | code | Meaning |
|---|---|---|
| 400 | bad_request, bad_json | Malformed request |
| 401 | unauthorized | No / invalid / revoked token or session |
| 402 | plan_required | Trial ended or plan does not include the feature |
| 403 | forbidden, insufficient_scope, cross_site | Role / scope / origin not allowed |
| 404 | not_found | Not in your workspace |
| 409 | conflict, not_configured | Duplicate, or the server is not set up for it |
| 413 | too_large | Body over 200 KB |
| 422 | validation_failed, export_rejected, integration_error | Input or business rule failed |
| 429 | rate_limited | Slow down |
| 500 | internal_error | Logged server-side; no details are returned |

## Lists

`?page=1&pageSize=25` (max 100) → `{ "data": [...], "page", "pageSize", "total", "pages" }`.

## Endpoints

| Method | Path | Notes |
|---|---|---|
| GET | /questionnaires | `?templates=1` for saved templates |
| POST | /questionnaires | Manager. Body: `{ name, description?, active?, isTemplate?, fields: [Field], scoring? }` |
| GET / PATCH / DELETE | /questionnaires/:id | PATCH `fields` replaces the ordered list; `agentIds` assigns; DELETE is soft |
| GET | /conversations | Filters `q, from, to` (YYYY-MM-DD, workspace time zone), `agentId, questionnaireId, leadStatus, verification, callIds, verifiedOnly=1` |
| GET | /conversations/:id | Call, analysis (summary, intent, score + reasons), questions, current answers, transcript, live events; `?history=1` |
| GET | /conversations/:id/answers | Current answers (+ history with `?history=1`) and progress |
| POST | /conversations/:id/verify | Signed-in Manager. Verifies all current extracted answers |
| PATCH | /answers/:id | Signed-in Manager. `{ value?, status?, note? }` — creates a new version; the old one is kept |
| POST | /exports | Signed-in Manager. `{ format: "xlsx" \| "csv", report: "records" \| "qa", filters }` → 202 queued |
| GET | /exports, /exports/:id | Status; `downloadUrl` when done |
| GET | /exports/:id/download | The file (kept 24 h) |
| GET | /integrations | Secrets masked |
| POST | /integrations/google/connect | Admin. `{ auth: "oauth" }` → `{ url }` to open in the browser; `{ auth: "service_account", spreadsheet }` → worksheets |
| POST | /integrations/n8n/configure | Admin. `{ id?, name, url, events[], mapping?, active, rotateSecret? }` → `{ id, secret? }` (secret only once) |
| GET | /integrations/logs | `?integrationId&status&event` |
| POST | /contacts | Write token. Upsert by phone: `{ phone, name?, email?, company?, city?, notes?, tags?, consent?, source?, agentId?, fields? }` → 201 created / 200 updated |
| POST | /calls | Write token. `{ contactId \| phone, agentId?, mode: "queue" \| "now", at? }` → 201 `started` / 202 `queued`; 409 `call_refused` |
| POST | /contacts/:id/callback | Write token. `{ at, note?, agentId? }` → 201 `scheduled` (dialer calls at that time, inside calling hours) |
| GET | /conversation-intelligence/overview | `?days=7\|30\|90` |
| GET | /conversation-intelligence/analytics | `?days=7\|30\|90` |

### Field

```json
{ "key": "budget", "label": "Budget", "prompt": "What budget do you have in mind?", "type": "number",
  "required": true, "options": [], "validation": { "min": 100000 },
  "conditions": [{ "dependsOnKey": "intent", "operator": "equals", "value": "Buy" }] }
```

Types: `short_text, long_text, number, yes_no, multiple_choice, single_choice, date, phone, email, location, custom`.
Conditions may only reference earlier questions. Answer statuses: `pending, extracted, verified,
needs_clarification, failed`. Lead statuses: `hot, warm, cold, not_interested, callback_required, qualified, disqualified`.

## Incoming automation (n8n → MultiVoice)

These three endpoints let n8n (or Zapier, Make, a website form) feed leads in and ask for calls. They need a
**read+write** API token and the Growth / Pro plan (or the free trial). They follow exactly the dialer's rules —
nothing here can call a person who has not agreed to be called:

- `consent: true` on `POST /contacts` records consent (keep it only when your form really asked for it);
  `consent: false` withdraws it. Without consent, `/calls` and `/callback` answer **409** `no_consent`.
- Do-Not-Call numbers, contacts marked WON / LOST / APPOINTMENT, and contacts past the attempt limit are refused.
- `mode: "queue"` (default) sets the contact's next call time; the dialer calls them in its next round inside calling
  hours, never more than *Max concurrent calls* at once. A `warnings` list says when automatic calling is switched off.
- `mode: "now"` places the call at once when calling is on, inside calling hours, under budget and a line is free.
  All lines busy → 202 `queued`. Outside hours → 409 `outside_hours` (use queue).

409 body: `{ "error": { "code": "call_refused", "message": "…", "details": { "reason": "no_consent" } } }`. Reasons:
`no_consent, do_not_call, status_excluded, max_attempts, no_provider, budget, outbound_off, outside_hours, provider_error, not_allowed`.

```bash
curl -X POST "https://YOUR-APP/api/v1/contacts" -H "Authorization: Bearer mv_…" -H "Content-Type: application/json" \
  -d '{ "phone": "+919876543210", "name": "Asha", "consent": true, "source": "n8n", "fields": { "budget": "80 lakh" } }'
```

```bash
curl -X POST "https://YOUR-APP/api/v1/calls" -H "Authorization: Bearer mv_…" -H "Content-Type: application/json" \
  -d '{ "phone": "+919876543210", "mode": "now" }'
```

## Examples

```bash
curl "https://YOUR-APP/api/v1/conversations?leadStatus=hot&pageSize=50" -H "Authorization: Bearer mv_xxxxxxxx_…"
```

```bash
curl -X PATCH "https://YOUR-APP/api/v1/questionnaires/<id>" -H "Authorization: Bearer mv_…" \
  -H "Content-Type: application/json" -d '{ "agentIds": [3, 7] }'
```
