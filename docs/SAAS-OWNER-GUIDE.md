# Running MultiVoice as your own AI-calling service (owner guide)

MultiVoice is a **white-label, prepaid AI voice-agent service**. You (the platform owner) hold every provider
account and key. Your customers sign up, recharge a wallet, build and train their agents, and pay per minute.
They never see which voice platform, telephone carrier or AI model is behind it.

## 1. How the business works

| Who | Does what |
|---|---|
| **You (platform owner)** | Keep the provider accounts (Vapi, telephone numbers, AI model keys) in the backend. Set the price per minute. Assign numbers and AI models to each workspace. Adjust wallets (+/−). Watch faults in Support & Health. |
| **Customer (workspace owner)** | Signs up (email or Google), gets the welcome credit, recharges the wallet (UPI/card via Razorpay), builds agents, trains them (Knowledge, Question builder), runs calls and campaigns, exports data, connects n8n. |
| **Money** | Recharge → wallet credit. Each finished call → `ceil(minutes) × rate` debited once, using the provider's own call length. Wallet empty → calls stop (data, exports and settings keep working). |

Your margin = what customers pay per minute − what the providers charge you per minute. Admin → Admin Console
shows both (provider cost converted at `USD_INR_RATE`, default 85).

## 2. One-time setup (server)

1. Deploy (Vercel + Postgres in Mumbai, see `docs/DEPLOY.md`). Required env: `DATABASE_URL`, `DIRECT_URL`,
   `AUTH_SECRET`, `ENCRYPTION_KEY`, `APP_URL`, `CRON_SECRET`.
2. Your own login: set `SEED_ADMIN_EMAIL`, `SEED_ADMIN_PASSWORD` (12+ characters) and run `npm run db:seed` once.
   That account is the **platform owner** (its workspace is never billed and sees the Platform menu).
3. Provider keys — **only in the backend**: either the env vars (`VAPI_API_KEY`, `OPENAI_API_KEY`,
   `GEMINI_API_KEY`, …, see `docs/API-KEYS.md`) or Platform → **Provider Keys** in the app (encrypted). Customers
   never see or enter keys.
4. Payments: `RAZORPAY_KEY_ID`, `RAZORPAY_KEY_SECRET`, `RAZORPAY_WEBHOOK_SECRET` + webhook events `order.paid`,
   `payment.captured` (see `docs/BILLING.md`).
5. Google sign-in: section 4 below.
6. A scheduler (cron-job.org) calling `/api/jobs/tick` and `/api/dialer/tick` every minute with
   `Authorization: Bearer <CRON_SECRET>` (retries, charging of calls whose webhook was lost, the dialer).
7. In the Vapi dashboard, restrict nothing to the browser: this app creates every browser call on the server,
   so the Vapi **public** key is not needed at all.

## 3. Daily operation (Platform menu)

- **Pricing & Wallet** — default ₹/min (₹6 to start), billing step (every started minute or per second),
  minimum recharge, welcome credit for new sign-ups, low-balance warning, GST %, whether browser test calls are
  charged.
- **Workspaces** — every customer: balance, rate, minutes and spend this month. Open one to:
  add (+) / deduct (−) money with a reason, set a special rate or a credit limit, suspend/activate, assign the AI
  model (and voice) for all its agents, add or move its phone numbers, re-activate its agents.
- **Support & Health** — backend faults only (see 5).
- **Provider Keys** — your provider accounts.

New number for a customer: Workspaces → customer → Phone numbers → add (your Twilio / SIP / Vapi number) → choose
the agent. Every inbound call first asks the app which agent answers, so the wallet is checked and the call is
capped at what the balance pays for.

## 4. "Continue with Google" (free, ~10 minutes)

1. console.cloud.google.com → create a project.
2. APIs & Services → **OAuth consent screen** → External → app name, support email, your domain → scopes
   `openid`, `email`, `profile` → **Publish app**.
3. Credentials → **Create credentials → OAuth client ID → Web application**:
   - Authorised JavaScript origin: `https://your-domain.com`
   - Authorised redirect URIs: `https://your-domain.com/api/auth/google/callback` (and
     `https://your-domain.com/api/integrations/google/oauth/callback` for Google Sheets)
4. Vercel → env: `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`; `APP_URL` must be exactly `https://your-domain.com`.
   Redeploy. The "Continue with Google" button on /login and /signup then works: an existing email signs in, a
   new one gets a new workspace with the welcome credit.

## 5. Privacy — what you can and cannot see

Customers' data is theirs. The admin console **never** shows a workspace's contacts, call transcripts,
recordings, extracted answers, caller phone numbers or automation payloads, and people's emails are masked.
You see only what you need to run and fix the service:

- faults per workspace (webhook / tool / analysis / wallet / payment / number / activation errors) with
  phone numbers, emails, links and keys **removed** before they are stored (`src/lib/ops.ts`);
- failed-call counts by reason, delivery failures, numbers and agents that are not working;
- wallet, rate, minutes and spend.

Every admin action (wallet adjustment, rate change, suspension, number change) is recorded in the audit log.
Be honest with customers in your terms: as the operator you run the servers and the database; the product
keeps their data out of your console and isolated from every other workspace.

## 6. When a customer says "it is not working"

1. Platform → Support & Health → filter by their workspace: the latest faults tell you where it broke
   (e.g. `webhook: end-of-call-report …`, `wallet: …`, `sync: …`).
2. Wallet empty? → they must recharge (or add a bonus).
3. Agents not activated / number errors → Workspaces → customer → **Activate agents** / retry the number.
4. Provider resting (credits ran out at the provider) → top up your provider account; it recovers itself.
5. Still unclear → Vercel → Logs, search for the workspace id shown in the fault.
