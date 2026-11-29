# Billing: 14-day trial, Razorpay and Stripe

Every new workspace starts a **14-day free trial with every feature** (no card). After it, the owner picks a
plan in **Billing** (`/app/billing`). Public prices are on `/pricing`.

| Plan | INR / month | INR / year | USD / month (Stripe) | Limits |
|---|---|---|---|---|
| Starter | ₹1,999 | ₹19,990 | $25 | 2 agents, 1 user |
| Growth | ₹4,999 | ₹49,990 | $59 | 10 agents, 5 users, Google Sheets, n8n, REST API |
| Pro | ₹9,999 | ₹99,990 | $119 | unlimited |

The prices shown in the app live in `src/lib/billing/plans.ts`. The amount actually charged is the plan /
price you create at Razorpay / Stripe — keep both the same. If the trial ends or a subscription lapses, data is
kept; agents, the dialer and integrations pause until a plan is active. A failed renewal gets 3 days of grace.
The platform owner's workspace (created by `npm run db:seed`) is never billed.

## Razorpay (India: UPI, cards, netbanking, wallets)

1. Dashboard → switch to **Test mode** first.
2. **Settings → API keys** → generate → `RAZORPAY_KEY_ID`, `RAZORPAY_KEY_SECRET`.
3. **Subscriptions → Plans → Create plan** six times (Starter / Growth / Pro × monthly / yearly):
   period monthly (interval 1) or yearly (interval 1), amount in INR as above. Copy each `plan_…` id into
   `RAZORPAY_PLAN_STARTER_MONTHLY`, `RAZORPAY_PLAN_STARTER_YEARLY`, … `RAZORPAY_PLAN_PRO_YEARLY`.
4. **Settings → Webhooks → Add**: URL `https://YOUR-APP/api/billing/razorpay/webhook`, a secret of your choice
   (→ `RAZORPAY_WEBHOOK_SECRET`), events: `subscription.activated`, `subscription.charged`, `subscription.pending`,
   `subscription.halted`, `subscription.cancelled`, `subscription.completed`, `subscription.paused`,
   `subscription.resumed`, `payment.failed`.
5. Test: on `/app/billing` press **Pay with UPI / card**. Test UPI id `success@razorpay` (or `failure@razorpay`),
   or Razorpay's test cards. The plan turns active only after the payment signature is verified on the server
   and Razorpay's subscription is fetched; renewals and cancellations arrive by webhook.
6. Going live: complete KYC, switch to live mode, create the same plans and a live webhook, and replace the keys.

## Stripe (international cards)

1. Dashboard → **Test mode**. **Developers → API keys** → secret key → `STRIPE_SECRET_KEY`.
2. **Product catalogue → Add product** "MultiVoice Starter" with a recurring monthly and a yearly price (USD);
   same for Growth and Pro. Copy the six `price_…` ids into `STRIPE_PRICE_STARTER_MONTHLY` … `STRIPE_PRICE_PRO_YEARLY`.
3. **Developers → Webhooks → Add endpoint**: `https://YOUR-APP/api/billing/stripe/webhook`, events
   `checkout.session.completed`, `customer.subscription.created`, `customer.subscription.updated`,
   `customer.subscription.deleted`, `invoice.paid`, `invoice.payment_failed`. Signing secret → `STRIPE_WEBHOOK_SECRET`.
4. **Settings → Billing → Customer portal**: enable it (lets customers update cards, download invoices, cancel).
5. Test with card `4242 4242 4242 4242`, any future date, any CVC. After checkout the page shows "Waiting for
   Stripe to confirm…" until the signed webhook arrives — the plan is never activated by the browser redirect.
   Locally: `stripe listen --forward-to localhost:3000/api/billing/stripe/webhook`.

## Security

- Secret keys and webhook secrets are server environment variables only; the browser only ever sees the public
  Razorpay key id.
- Webhooks are verified (HMAC-SHA256, constant-time compare; Stripe also checks a 5-minute timestamp window)
  and each event id is applied once (`BillingEvent`).
- The plan is always derived from the provider's plan / price id, never from what the browser sends.
- Every change is written to the audit log (`billing.*`).
