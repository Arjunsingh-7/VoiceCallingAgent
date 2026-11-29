# Billing: prepaid wallet, pay per minute

MultiVoice is sold as **prepaid calling**. Each workspace has a **wallet**. The customer recharges it with
Razorpay (UPI, cards, netbanking, wallets), and every billed call minute is subtracted from it. There is no
subscription, and every feature is included.

- **Platform owner (you):** set prices in **Admin → Pricing & Wallet** and give or remove credit per
  workspace in **Admin → Workspaces**. All provider keys (Vapi, telephony, AI models) stay on the server;
  customers never see or enter them.
- **Customers:** see their balance, rate, recharge history and usage in **Wallet & Billing**
  (`/app/billing`). They can download the ledger as CSV.
- **The platform owner's own workspace** (created by `npm run db:seed`) is never charged.

## How charging works

| Setting (Admin → Pricing & Wallet) | Default | Meaning |
|---|---|---|
| Default rate | ₹6 / min | Price per billed minute. It can be changed per workspace in Admin → Workspaces. |
| Billing step | 60 s | 60 = every started minute (61 s → 2 min); 1 = per second. |
| Minimum recharge | ₹500 | Smallest amount a customer can pay. |
| Welcome credit | ₹50 | Free credit for every new sign-up, so they can try real calls. |
| Low-balance warning | ₹200 | Below this the owner sees a banner and gets one e-mail (when Resend is configured). |
| Bill test calls | on | Browser test calls use real minutes, so they are charged too. |
| GST % | 0 | Added on top of a recharge at checkout (credit ₹1,000 + 18% → pays ₹1,180). |

- A call is charged **once**, when it ends. The length used is Vapi's own record of the call (start and end
  time), never a number from the browser. Calls with no talk time (not answered, failed) cost nothing.
- A new call starts only if the wallet covers at least one billing step. It is capped at the length the
  balance pays for: outbound calls, inbound calls (through `assistant-request`) and browser tests alike.
- **Empty wallet:** calls, campaigns and test calls pause. The customer keeps full access to their data,
  CRM, exports and settings. A per-workspace **credit limit** (Admin → Workspaces) lets trusted customers go
  below zero.
- If a webhook is lost, the jobs tick (`/api/jobs/tick`) charges any finished call that was not charged yet.
- Every movement is a row in the wallet ledger (`WalletTransaction`): `recharge`, `call`, `adjustment`,
  `bonus`, `refund`. Each row stores the balance after it.

## Razorpay setup (recharges)

You do **not** connect your UPI ID or bank account to the app. Razorpay collects the money and settles it to
the bank account in your Razorpay KYC, usually within T+2 working days.

1. Sign up at razorpay.com and complete **KYC**: PAN, business details, your website with Terms, Privacy,
   Refund and Contact pages, and **your bank account**.
2. Dashboard → switch to **Test mode** first.
3. **Account & Settings → API keys** → generate a key → `RAZORPAY_KEY_ID`, `RAZORPAY_KEY_SECRET`.
4. **Account & Settings → Webhooks → Add**:
   - URL: `https://YOUR-DOMAIN/api/billing/razorpay/webhook`
   - Secret: any long random text → `RAZORPAY_WEBHOOK_SECRET`
   - Events: **`order.paid`** and **`payment.captured`** (keep the old `subscription.*` events only if you
     still have subscription customers).
5. Put the three variables in Vercel → Settings → Environment Variables and **redeploy**.
6. **Test:** sign in as a workspace owner → Wallet & Billing → choose ₹500 → Recharge.
   - In Razorpay's test checkout, pay by UPI with `success@razorpay` (or test card `4111 1111 1111 1111`,
     any future expiry, any CVV).
   - The balance goes up at once, and a "Recharge" row appears in the history.
   - `failure@razorpay` shows a failed payment, and nothing is credited.
7. **Go live:** once KYC is approved, switch to Live mode, generate live keys, add the webhook again in Live
   mode, replace the three variables in Vercel and redeploy.

Plans no longer need to be created in Razorpay. The `RAZORPAY_PLAN_*` and `STRIPE_*` variables are only for
old subscriptions and can be left empty.

### What happens on a recharge (security)

1. The server checks the amount: whole rupees, at least the minimum, at most ₹10,00,000.
2. The server creates a Razorpay **order** whose notes hold the workspace id and the wallet credit. The
   browser cannot change them. Orders capture automatically.
3. The browser opens Razorpay Checkout with the order id and gets back `payment_id`, `order_id` and a
   signature.
4. The server verifies the signature, `HMAC-SHA256(key_secret, "<order_id>|<payment_id>")`. It then asks
   Razorpay for the payment (it must be *captured* and belong to that order) and for the order (the credit
   comes from its notes). Only then does it credit the wallet.
5. The webhook (`order.paid` / `payment.captured`) runs the same check. If the customer closes the tab after
   paying, the money is still credited.
6. Each payment is credited **once** (ledger reference `razorpay:<payment id>`), however many times the
   browser or the webhook report it.

## Admin adjustments

In **Admin → Workspaces → (workspace)** the platform owner can:

- **Add credit (+)** or **remove credit (−)**, with a note, for example a refund, goodwill credit or an
  offline bank transfer. Each adjustment is a ledger row with the admin's id and shows in the customer's
  history.
- **Set the workspace's own rate** (₹/min) and **credit limit**.
- **Assign** phone numbers and the AI model.

## Environment variables

| Variable | Needed for |
|---|---|
| `RAZORPAY_KEY_ID`, `RAZORPAY_KEY_SECRET` | Creating recharge orders and verifying payments |
| `RAZORPAY_WEBHOOK_SECRET` | The webhook that credits wallets when the browser did not report back |
| `RESEND_API_KEY`, `EMAIL_FROM` | Optional: low-balance e-mails |

None of these ever reach the browser, except the Razorpay **key id**, which Checkout needs and which is public
by design.
