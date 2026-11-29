# Integrations: n8n / webhooks, Google Sheets, exports, background jobs

Everything here is per workspace and set up in **Intelligence → Integrations** (workspace admins; Growth and Pro
plans, and during the free trial). Secrets are stored encrypted and never shown again after creation.

## Events

| Event | When |
|---|---|
| `call.started` | A call was answered (status in-progress). Small payload: callId, direction, agentId, contactId, from, to |
| `call.completed` | A call ended and its post-call analysis finished |
| `call.failed` | A call could not be placed, or ended as failed / no answer / busy (`stage`: `dial` or `call`, `outcome`, `reason`) |
| `answer.extracted` | The agent recorded an answer during the call (same payload as `conversation.answer.extracted`) |
| `answer.verified` | Answers were verified (same payload as `conversation.verified`) |
| `conversation.answer.extracted` | Older name of `answer.extracted` — still sent |
| `conversation.verified` | Older name of `answer.verified` — still sent |
| `lead.qualified` | Lead status became hot / qualified |
| `lead.followup_required` | The analysis says the team must follow up |
| `appointment.booked` | The agent booked an appointment |
| `export.requested` | Someone queued an Excel / CSV export |

`answer.*` and `conversation.*` are both emitted for every answer, so existing workflows keep working; subscribe to
one name only, or the same answer arrives twice. To send leads *into* MultiVoice and ask for calls from n8n, see
"Incoming automation" in `docs/API.md` (`POST /api/v1/contacts`, `/calls`, `/contacts/:id/callback`).

Each event is queued once per integration (idempotency key) in the outbox and delivered right after the request
that caused it. Failures are retried after 1 min, 5 min, 30 min, 2 h and 6 h; after 6 attempts the delivery is
marked failed and shown in the integration's log with the receiver's answer.

## n8n (or any HTTPS webhook)

1. In n8n add a **Webhook** node: method `POST`, path of your choice, "Respond" immediately. Copy its
   **Production URL** (must be `https://…` and reachable from the internet; private / local addresses are refused).
2. In MultiVoice: Integrations → **Add n8n webhook**, paste the URL, pick the events, save. Copy the **signing
   secret** shown once (you can rotate it later).
3. Payload (unless you set a payload mapping):

```json
{ "event": "lead.qualified", "id": "lead.qualified:1234", "occurredAt": "2026-11-30T09:05:00.000Z",
  "data": { "callId": 1234, "leadStatus": "hot", "leadScore": 82, "...": "..." } }
```

   Headers: `X-MultiVoice-Event`, `X-MultiVoice-Delivery` (use it to ignore duplicates),
   `X-MultiVoice-Timestamp`, `X-MultiVoice-Signature: sha256=<hex>`.
4. Verify the signature in a **Code** node right after the Webhook node (set the Webhook node's "Raw body" option
   on, store the secret in an n8n credential or environment variable):

```js
const crypto = require('crypto');
const secret = $env.MULTIVOICE_SECRET;            // the signing secret
const h = $json.headers;
const raw = $json.body ? JSON.stringify($json.body) : $binary.data; // raw body when "Raw body" is on
const ts = h['x-multivoice-timestamp'];
const want = 'sha256=' + crypto.createHmac('sha256', secret).update(`${ts}.${raw}`).digest('hex');
if (want !== h['x-multivoice-signature'] || Math.abs(Date.now() / 1000 - Number(ts)) > 300) {
  throw new Error('Invalid MultiVoice signature');
}
return $input.all();
```

**Payload mapping** (optional): send only chosen fields, e.g. `phone → data.phone`, `score → data.leadScore`.
`event` and `id` are always included.

Then use n8n for WhatsApp, e-mail, CRM (HubSpot, Zoho, Salesforce) or Slack steps. To pull data instead, create an
API token under **API & tokens** and call the REST API (`/api/v1/conversations`, see `/api/v1/openapi.json`).

## Google Sheets

Rows are written **one per call**, keyed by the **Call ID in column A**: a call that is analysed again or verified
later updates its row instead of adding a duplicate. The first row holds the column titles you chose.

### Option 1 — shared with a service account (recommended, no Google review)

Platform owner, once:
1. Google Cloud Console → create a project → **APIs & Services → Library → Google Sheets API → Enable**.
2. **IAM & Admin → Service accounts → Create**; no roles needed. Open it → **Keys → Add key → JSON**.
3. In the server environment set `GOOGLE_SERVICE_ACCOUNT_EMAIL` (`client_email` from the JSON) and
   `GOOGLE_SERVICE_ACCOUNT_PRIVATE_KEY` (`private_key`, keep the `\n` escapes on one line).

Each workspace: open the spreadsheet → **Share** → add that service-account e-mail as **Editor** → paste the
spreadsheet link in MultiVoice, choose the tab and columns → **Test** → save.

### Option 2 — Connect with Google (OAuth)

Platform owner, once: Google Cloud Console → **APIs & Services → OAuth consent screen** (External; add the
`…/auth/spreadsheets` scope) → **Credentials → Create OAuth client ID → Web application** → authorised redirect URI
`<APP_URL>/api/integrations/google/oauth/callback`. Set `GOOGLE_CLIENT_ID` and `GOOGLE_CLIENT_SECRET`.
Until Google verifies the app (needed beyond 100 users for the spreadsheets scope), add customers as test users.

Each workspace: **Connect with Google** → approve → pick the spreadsheet and tab → save. The refresh token is
stored encrypted; disconnect by deleting the integration (and removing access at myaccount.google.com).

## Excel / CSV exports

Intelligence → **Exports** (or the Extracted data table): choose records or the full question-and-answer report,
XLSX or CSV, and filters (date range, agent, questionnaire, lead status, verified answers only, selected rows).
The file is built in the background, kept for **24 hours** and downloaded only by signed-in members of the
workspace. Each row has the Call ID, a link to the call and the recording link (recordings open only for signed-in
members). Up to 50,000 calls per export.

## Background jobs (cron)

`/api/jobs/tick` (with `Authorization: Bearer <CRON_SECRET>`) sends due deliveries and retries, builds queued
exports, expires old export files and applies the data-retention setting (transcripts, answers and recording links
older than Settings → retention days are deleted; the call record and its summary stay).

- Vercel **Hobby** runs cron jobs once a day (configured in `vercel.json`). Deliveries also run right after each
  request, so a daily tick only matters for **retries**.
- For prompt retries, add a free external scheduler (e.g. cron-job.org) calling
  `GET https://<your-domain>/api/jobs/tick` every minute with the header `Authorization: Bearer <CRON_SECRET>`.
  On Vercel Pro you can set the `vercel.json` schedule to `* * * * *` instead.
