# API keys — what you need, what is free, where to paste it

There are two kinds of keys:

- **Platform keys** are yours as the SaaS owner. They go in the server `.env` on your host, such as Vercel → Settings → Environment Variables. Customers never see them.
- **Workspace keys** belong to each customer workspace. You paste them in the app at **/app/connections** (and add phone numbers at **/app/numbers**). They are encrypted with AES-GCM (`ENCRYPTION_KEY`) and stored per workspace. They are write-only: after saving, the app shows "Saved" and never displays the key again. One workspace can never read or use another workspace's keys.

> Free tiers change often. The "free" column shows what each provider offered when this was written. Check the provider's pricing page before you rely on it.

## 1. Minimum to get a real phone call working

| # | Key | Where | Free? | Get it |
|---|---|---|---|---|
| 1 | **Vapi private key + public key** | Connections → Voice platforms → Vapi | Trial credit on signup | dashboard.vapi.ai → Organization → API Keys |
| 2 | **A phone number** — Twilio, Vonage, Telnyx, a SIP trunk, or a free Vapi number | Numbers → Add number | Twilio trial credit (calls only verified numbers, plays a trial notice). Free Vapi number: US only, inbound only | console.twilio.com |
| 3 | Nothing else | — | Vapi includes a default LLM, voice and transcriber, billed by Vapi | — |

With only these two, inbound and outbound calls work, and so do transcripts, recordings, the Conversation Intelligence answers and the Excel export.

## 2. AI model keys (optional — "bring your own key")

You pick the model per agent (Agents → agent → **AI model**). Analysis after the call uses the provider chosen under Connections → **Analysis provider**.

| Provider | Free? | Good for | Get it |
|---|---|---|---|
| **Groq** | Free tier (rate limited) | Fastest replies, cheapest testing | console.groq.com/keys |
| **Google Gemini** | Free tier in AI Studio (rate limited) | Hindi and English, cheap | aistudio.google.com/apikey |
| **OpenRouter** | Some models are free (ids end in `:free`), rate limited | One key for many models | openrouter.ai/keys |
| **OpenAI** | Pay as you go | GPT-4.1 / GPT-5 family; the default (gpt-4.1-mini) | platform.openai.com/api-keys |
| **Anthropic** | Pay as you go | Claude Sonnet and Haiku; careful, polite conversations | console.anthropic.com → API keys |
| **DeepSeek** | Pay as you go (low price) | Cheap reasoning | platform.deepseek.com |

On calls, Vapi runs the LLM. When you **Connect** an agent, the app also tries to register your model key with Vapi as a credential, so model usage is billed to your own account. If Vapi refuses, Connect still works and Connections shows the error.

## 3. Voices and speech (optional)

| Provider | Free? | Notes |
|---|---|---|
| **Vapi voices** (Naina, Sagar…) | Included | Default; Indian-English voices |
| **ElevenLabs** | Free plan with monthly characters | The most human voices (v3 conversational, flash) |
| **Cartesia** | Free tier | sonic-3; very low latency |
| **Deepgram** | Free credit on signup | Speech-to-text (nova-3 multilingual, Hindi + English) |
| **Sarvam AI** | Free credits on signup | Indian voices (bulbul v3: shubh, priya, ritu…). Connected through the app's `/api/voice/sarvam/<workspace>` bridge. It speaks Hindi-IN. Sarvam *speech-to-text* is not available on calls: it needs a streaming bridge that is not built yet |

## 4. Telephony — inbound and outbound

| Provider | Inbound | Outbound | Free? | What to paste |
|---|---|---|---|---|
| **Twilio** | ✅ | ✅ | Trial credit | Number, Account SID, Auth Token |
| **Vonage** | ✅ | ✅ | Trial credit | API key + secret (Connections), number |
| **Telnyx** | ✅ | ✅ | Paid (small top-up) | API key (Connections), number |
| **SIP trunk** — Plivo, Exotel, Tata Smartflo, Knowlarity or any SIP provider | ✅ | ✅ | Paid | SIP gateway host, optional username and password, number |
| **Free Vapi number** | ✅ | ❌ | Free | Area code only (US) |

**India:** to call Indian mobiles you need an Indian provider (Exotel, Plivo India, Tata Smartflo) connected over SIP, with KYC done and the TRAI/DLT rules followed. Twilio Indian numbers need a regulatory bundle. Outbound calls always follow the workspace consent, DNC and calling-hours rules, and the app never bypasses them.

**How many calls at once?** Each provider limits how many calls run at the same time: Vapi by plan and line count, the SIP trunk by channel count. The dialer's **Max concurrent** setting stays at or below what your provider allows. n8n only *triggers* calls through `POST /api/v1/calls`; the dialer queues them and never goes over the limit.

## 5. Automation, export, email, payments

| Key | Level | Free? | Where |
|---|---|---|---|
| n8n / any webhook URL + signing secret | Workspace | n8n self-hosted is free | Automations → Webhooks |
| REST API token (for n8n → MultiVoice) | Workspace | Free | Developers → API tokens |
| **Google sign-in / sign-up** ("Continue with Google") | Platform env | Free | `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET` (see §7) |
| Google Sheets (service account *or* "Connect with Google") | Platform env + workspace | Free | `GOOGLE_SERVICE_ACCOUNT_*` or the same `GOOGLE_CLIENT_ID/SECRET` |
| Resend (password-reset and invite emails) | Platform env | Free tier | `RESEND_API_KEY`, `EMAIL_FROM` |
| Razorpay | Platform env | Test mode is free | `RAZORPAY_*` (see BILLING.md) |
| Stripe | Platform env | Test mode is free | `STRIPE_*` (see BILLING.md) |

## 6. Platform `.env` (server owner only)

Required: `DATABASE_URL`, `DIRECT_URL`, `AUTH_SECRET`, `ENCRYPTION_KEY`, `APP_URL`, `CRON_SECRET`.
Optional: `SIGNUP_MODE`, `RESEND_API_KEY`, `EMAIL_FROM`, the platform Vapi/Dograh/Twilio keys (only for the demo workspace), and the billing and Google variables above.

Never commit `.env`, never paste keys in chat or email, and rotate any key that was shared by mistake.

## 7. "Continue with Google" — setup (10 minutes, free)

1. Open console.cloud.google.com → create (or pick) a project.
2. **APIs & Services → OAuth consent screen**: user type **External**, app name "MultiVoice", support email, your logo
   (optional), authorised domain = your site's domain. Scopes: `openid`, `email`, `profile` (no Google review needed
   for these). Press **Publish app** so anyone can sign in (in "Testing" mode only listed test users can).
3. **Credentials → Create credentials → OAuth client ID** → type **Web application**:
   - Authorised JavaScript origin: `https://your-domain.com`
   - Authorised redirect URIs: `https://your-domain.com/api/auth/google/callback` and
     `https://your-domain.com/api/integrations/google/oauth/callback` (the second one is for Google Sheets)
   - For local testing also add `http://localhost:3000` and `http://localhost:3000/api/auth/google/callback`.
4. Put the client ID and secret in the server env as `GOOGLE_CLIENT_ID` and `GOOGLE_CLIENT_SECRET`, make sure
   `APP_URL` is exactly your public URL, and redeploy.

How it behaves: a Google email that already has an account signs in; a new one gets a new empty workspace with the
14-day trial and lands on the welcome step. Only Google-verified emails are accepted. A Google-only user can add a
password later with "Forgot password".

## 8. Payments — how the money reaches you

**Razorpay (India — recommended).** You do **not** connect your UPI ID or bank account to this app. You:
1. Sign up at razorpay.com and finish **KYC**: PAN, business type (individual/proprietor is allowed), GST if you have it,
   your website URL with Terms, Privacy, Refund and Contact pages, and **your bank account** (this is where Razorpay
   pays you — settlements, usually T+2 working days).
2. Customers then pay with **UPI, cards, netbanking or wallets** in Razorpay's checkout; Razorpay collects the money and
   settles it to that bank account. Subscriptions (auto-renew) work with cards and UPI AutoPay.
3. Dashboard → **Subscriptions → Plans**: create 6 plans (Starter/Growth/Pro × monthly/yearly) and copy each `plan_…` id
   into `RAZORPAY_PLAN_*`.
4. Dashboard → **Account & Settings → API keys**: generate a key → `RAZORPAY_KEY_ID`, `RAZORPAY_KEY_SECRET`.
5. Dashboard → **Webhooks** → URL `https://your-domain.com/api/billing/razorpay/webhook`, a secret of your choice
   → `RAZORPAY_WEBHOOK_SECRET`; events: `subscription.*` and `payment.failed`.
6. Test first with **Test mode** keys (no real money; test UPI id `success@razorpay`), then switch to Live keys.

**Stripe (international cards).** Same idea: account + business verification + bank account → secret key
(`STRIPE_SECRET_KEY`), 6 prices (`STRIPE_PRICE_*`) and a webhook (`STRIPE_WEBHOOK_SECRET`, URL
`/api/billing/stripe/webhook`). Note: Stripe's onboarding for India-registered businesses has been restricted
(invite-only) — check stripe.com/in before relying on it; Razorpay alone is enough for Indian customers, and Razorpay
International can take foreign cards once enabled on your account.

Full details: docs/BILLING.md.

## 9. Website demo bot ("Talk to the bot" on /demo and the landing chat)

The demo bot replies with a real AI model, grounded on each example business's facts, and falls back to the
built-in FAQ bot when no key is set, a free quota runs out, or the AI is slow (over about 9 seconds). Keys stay
on the server; visitors never see which AI answers (it introduces itself as MultiVoice AI).

| Variable (platform env, or the platform owner's Connections page) | Free? | Notes |
|---|---|---|
| `GEMINI_API_KEY` | Free tier in Google AI Studio (rate limited) | **Recommended**, tried first. Good Hindi and English. aistudio.google.com/apikey |
| `GROQ_API_KEY` | Free tier (rate limited) | Tried second; very fast. console.groq.com/keys |
| `OPENROUTER_API_KEY` | Free models (ids end in `:free`) | Tried third. openrouter.ai/keys |

Optional model overrides: `DEMO_GEMINI_MODEL` (default `gemini-2.5-flash`), `DEMO_GROQ_MODEL` (default
`llama-3.3-70b-versatile`), `DEMO_OPENROUTER_MODEL` (default `meta-llama/llama-3.3-70b-instruct:free`). Each visitor
address gets up to 150 AI replies a day (40 messages per 5 minutes); after that the FAQ bot answers.
