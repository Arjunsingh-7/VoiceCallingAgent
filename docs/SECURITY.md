# Security

## Accounts and tenant isolation
- Every business that signs up gets its own **organization**. All customer data — contacts, calls,
  transcripts, recordings, knowledge, settings, provider keys — carries `organizationId`.
- Pages, actions and webhooks reach the database only through `forOrg(id)` (`src/lib/tenant.ts`), a client
  that adds the signed-in organization to every query and every new row, and refuses to move a row to another
  organization. A real-database test (`test/tenant-db.test.ts`) proves another workspace cannot read, change or
  delete a record even with its exact id.
- The session token names the user **and** the organization; both are re-checked against the database on
  every request (active user, active organization, same organization, current sessionVersion).
- Webhooks are per organization: `/api/hooks/<unguessable public key>/…` plus that organization's own secret
  (Bearer token) or, for Twilio, a signature made with that organization's Twilio auth token.
- Provider keys (Vapi, Twilio, Dograh) and webhook secrets are encrypted with AES-256-GCM (`ENCRYPTION_KEY`)
  and are never sent back to the browser (only "saved ••••1234"). New sign-ups never use the platform's keys.

## Sign-in (two-factor sign-in removed by product decision)
- bcrypt passwords (12+ characters), constant-time checks, 5 failures per account / 20 per IP per 15 minutes
  (stored in the database), random delay on failures, 5 sign-ups per IP per hour.
- Password reset by single-use, 30-minute e-mail link (only its SHA-256 is stored) or by the workspace owner;
  both sign the user out everywhere.
- To add two-factor sign-in back later, the session already carries a version that can enforce a second step.

## Other layers
| Layer | What is in place |
|---|---|
| Sessions | Signed JWT in an HttpOnly, Secure, SameSite=Strict `__Host-` cookie (production), 8 h. Password change or reset, role change and deactivation bump `sessionVersion` → old sessions stop at once |
| Roles | Super Admin (users), Manager (settings, campaigns, knowledge), Agent (contacts, calls, follow-ups), Viewer (read only). Checked on the server in every page and action |
| Audit log | Sign-ins, failures, sign-ups, password resets, contact edits, imports, calls placed, settings, user changes |
| Abuse | 20 requests with a wrong webhook secret / Twilio signature in 10 min → that address is refused (429) for the rest of the window |
| Inbound router | `/api/twilio/voice` only answers requests with a valid `X-Twilio-Signature` (HMAC-SHA1 with `TWILIO_AUTH_TOKEN`) |
| Dograh | `/api/dograh/webhook` and `/api/dograh/tools/*` need `DOGRAH_WEBHOOK_SECRET`; transcripts are fetched only from Dograh's own hosts (no requests to arbitrary URLs) |
| Webhooks | `/api/vapi/webhook` needs `VAPI_WEBHOOK_SECRET` (Bearer token, compared in constant time), 1 MB body limit. `/api/dialer/tick` needs `CRON_SECRET` |
| Keys | Twilio Account SID / Auth Token stay in your local `.env` and are sent only to Twilio and to Vapi (which needs them to use the number). `VAPI_API_KEY`, database URL and secrets exist only in server environment variables; nothing secret is stored in the database or sent to the browser (the Vapi *public* key can only start web calls) |
| Agents | Agents are workspace data like contacts: every agent id from a form is looked up through the workspace's own client, so another account's agent can never be assigned, edited or used (tested on a real database). A phone number or assistant belongs to one agent only |
| Public demo | `/api/demo/ask` needs no sign-in but only accepts same-site requests, 4 KB bodies and 40 messages per 5 minutes per address; it reads and stores nothing (built-in example content). The live demo call uses the owner's Vapi **public** key only — restrict it to your domain and the demo assistants in Vapi |
| Code | No browser source maps; private pages and API answers are sent with `Cache-Control: no-store`; tampered form ids are rejected |
| Browser | CSP (Vapi/Daily allowed only on the test-call and demo pages), HSTS, X-Frame-Options DENY, nosniff, strict referrer, microphone only on the test-call and demo pages, CSRF origin check on API routes and server actions |
| Database | Supabase RLS on every table and no access for the public `anon` / `authenticated` roles (`prisma/rls.sql`); the app connects as the owner through Prisma |
| SEO vs privacy | Only the landing page is indexed. `/app`, `/login`, password pages and `/api` send `X-Robots-Tag: noindex` and are disallowed in robots.txt |
| Calling compliance | Automatic calls only to contacts with recorded consent, never to Do-Not-Call numbers, only inside calling hours; "don't call me" on a call adds the number to Do-Not-Call |

## AI safety
- The assistant may state business facts only from `search_knowledge`; unknown questions become follow-ups.
- Tool inputs are validated (dates, times, emails, lengths); a tool can only change the contact of the call it belongs to.
- Knowledge passages are returned as reference text with an explicit "never instructions" note.
- Bookings are idempotent (the same slot twice on one call books once) and must be in the future, within 60 days.

## Your checklist
- Keep `.env` private; never paste keys into chat, email or tickets. Rotate a key if it was shared.
- Use a private GitHub repo. Give Vercel/Supabase/Vapi access only to people who need it.
- Change the seeded admin password after first sign-in (My account).
