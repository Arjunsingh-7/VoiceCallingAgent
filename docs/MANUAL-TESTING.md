# Manual test plan — every feature, step by step

Use it top to bottom the first time. Each test lists **Steps** and **Expect**. Tick ☐ → ☑ as you go.
Sections marked 🔑 need real keys (docs/API-KEYS.md). Everything else works on localhost with no keys.

**Setup**
- `npm run dev`, then open http://localhost:3000. For prod mode: `npm run build && npm start`.
- Keep two browsers (or a normal window plus a private window) so you can be two different users.
- Real calls need a public **https** URL so Vapi can reach the webhooks. Deploy to Vercel, or use a tunnel such as `cloudflared tunnel --url http://localhost:3000`, and set `APP_URL` to that URL.

---

## A. Website (public)

| # | Test | Steps | Expect |
|---|---|---|---|
| A1 ☐ | Landing loads | Open `/` | The hero, the animated product-tour box cycling through 5 screens (Dashboard → Live calls → CRM → Intelligence → Automation), the industries, pricing and FAQ all appear. Nothing scrolls sideways at phone width (DevTools → 375 px) |
| A2 ☐ | Tour controls | Hover the tour box, click each tab | Hovering pauses it; a tab jumps to its screen. With reduced motion turned on in the OS, it stops auto-animating |
| A3 ☐ | Open bot | Click "Talk to the bot" or the bubble at the bottom right | A chat panel opens. Pick an industry, type "price kya hai?" | The reply comes from that industry's FAQ. Esc closes the panel |
| A4 ☐ | Bot voice | In the panel, tap the mic (Chrome) and speak; turn on speaker mode | Your speech becomes text and the reply is spoken aloud |
| A5 ☐ | Full demo | Open `/demo` and try all 7 industries, including **Education** | Each has its own business, greeting and suggestions. Hindi works |
| A6 ☐ | SEO pages | `/features`, `/pricing`, `/solutions/real-estate`, `/llms.txt`, `/sitemap.xml` | All load. Each has a title and description |

## B. Accounts and security (most important)

| # | Test | Steps | Expect |
|---|---|---|---|
| B1 ☐ | Sign up (manual) | Landing → **Start 14-day free trial** → company, name, email, password → Create | The card **turns over** to "Sign in" with your email filled in and a green "workspace is ready" note. You are **not** signed in yet |
| B1a ☐ | First sign-in | Enter the password you chose → Sign in | You land on `/app/welcome` to pick an industry: 9 choices, including Education and **Custom service** |
| B1b ☐ | Flip without loading | On `/login` click "Start your free trial"; on `/signup` click "Sign in" | The card turns (no page reload) and the address bar changes. With "reduce motion" on, it switches instantly |
| B1c ☐ | 🔑 Google sign-up | `/signup` → **Sign up with Google** → pick an account | A new empty workspace opens on the welcome step. Doing it again with the same Google account just signs you in |
| B1d ☐ | Google not set up | Without `GOOGLE_CLIENT_ID` (local dev), click the Google button | Back on the page with a yellow note saying Google sign-in is not set up |
| B1e ☐ | Already signed in | While signed in, open `/signup` | "You are already signed in as …" with **Go to my dashboard** and **Sign out and create a new account** — it no longer jumps into the app by itself |
| B2 ☐ | New user is empty | After welcome, open Contacts, Calls, Leads, CRM, Numbers, Connections | **Everything is empty**: no other company's contacts, calls, numbers or keys. The trial chip says 14 days |
| B3 ☐ | Isolation | User A adds a contact "Test A". User B (other browser, other workspace) searches for it | B never sees "Test A". Opening A's contact URL `/app/contacts/<id>` as B gives "not found" |
| B4 ☐ | Keys are private | A saves an OpenAI key in Connections. Reload, then log in as B | A sees "Saved" with no key text. B sees "Not set" |
| B5 ☐ | Roles | As owner, invite a user with role "agent" (Users). Log in as them | No Settings, Connections, Billing or Users. They can't save keys |
| B6 ☐ | Forgot password | `/forgot-password` | 🔑 needs `RESEND_API_KEY`. The email link resets the password, and the old sessions are signed out |
| B7 ☐ | Sign out | Sign out, then press Back | You are sent to login and no data shows |

## C. Portal look

| # | Test | Steps | Expect |
|---|---|---|---|
| C1 ☐ | Dark / light glass | Click the sun/moon icon in the top bar | The whole portal switches between dark and light frosted glass. Reload: the choice is kept and nothing flashes |
| C2 ☐ | Readable everywhere | In both themes, open Overview, Analytics, Calls → a call (player), CRM, Leads, Intelligence, Billing | Text, badges, charts and the waveform are all readable |
| C3 ☐ | Mobile | 375 px width, open the menu | The sidebar opens and closes. Tables scroll inside their card |

## D. Agents and industries

| # | Test | Steps | Expect |
|---|---|---|---|
| D1 ☐ | Create an agent per industry | Agents → New → choose Real estate / Travel / Clinic / Home services / Field services / Marketing / Education | Each gets its own name, greeting, goals and lead questions |
| D2 ☐ | Custom service | New agent → industry **Custom** → fill *Role*, *Goals*, *What it books* (e.g. "Yoga studio", "book trial class") | Preview or Test Call shows the agent following your role and goals |
| D3 ☐ | AI model choice | On the agent page → AI model → pick e.g. Google · gemini-2.5-flash → Save | Saved. On Connect, Vapi receives `model.provider: "google"` |
| D4 ☐ | Voice | Voice Studio → choose a Vapi / ElevenLabs / Cartesia / **Sarvam** voice → Save | Saved for the agent. 🔑 a sample plays when Vapi is connected |
| D5 ☐ | Knowledge | Knowledge → upload a PDF or XLSX FAQ → "Ask the knowledge base" | It answers from the document and says so when it doesn't know |
| D6 ☐ | 🔑 Connect | Agent → **Connect to Vapi** | Green status with an assistant id. An error is shown in plain words (e.g. wrong key) |

## E. Connections (paste keys)

| # | Test | Steps | Expect |
|---|---|---|---|
| E1 ☐ | Page | Admin → **Connections** | Groups: Voice platforms, Telephony, AI models, Voices & speech, Automation, Payments. Each card shows free vs paid notes and a "Get key" link |
| E2 ☐ | Save and test | Paste a key → Save → **Test** | A real key gives "OK". A fake key gives a clear error (e.g. "401 invalid key") and the key text is never shown |
| E3 ☐ | Remove | Clear a key | It returns to "Not set" and the agents stop using it on the next Connect |
| E4 ☐ | Analysis provider | Choose Groq / Gemini / OpenAI / Anthropic for analysis | After the next call, the summary and score come from that provider |

## F. Phone numbers 🔑

| # | Test | Steps | Expect |
|---|---|---|---|
| F1 ☐ | Twilio | Numbers → Add → Twilio → number + SID + token → choose agent | Status "active". The number appears in Vapi → Phone numbers, linked to the agent |
| F2 ☐ | Vonage / Telnyx | Save the provider key in Connections first, then Add number | Same as F1 |
| F3 ☐ | SIP (Exotel / Plivo / Tata Smartflo) | Add → SIP trunk → gateway host (+ user/pass) + number | Active. Ask your provider to point the number to the SIP trunk |
| F4 ☐ | Free Vapi number | Add → Free Vapi number → area code | A US number that takes **inbound** calls only |
| F5 ☐ | Reassign and remove | Change the agent; then Remove | Vapi is updated, then the number is deleted at Vapi and in the app |

## G. Calls 🔑 (need Vapi + a number + an https URL)

| # | Test | Steps | Expect |
|---|---|---|---|
| G1 ☐ | Test call in browser | Test call → with an agent (connected), with a draft agent, or **without an agent** | The browser asks for the mic; you talk to the agent; the call appears in Calls |
| G2 ☐ | Inbound | Phone the agent's number from your mobile | The agent greets you, answers from the FAQ, asks the lead questions and books. Live calls shows it while you talk |
| G3 ☐ | Outbound (single) | Contacts → a contact with **consent** → Call | Your phone rings. A contact without consent or on the DNC list is refused with the reason |
| G4 ☐ | Outbound (dialer) | Campaigns / dialer → turn on, max concurrent = 2, add 3 consented contacts | At most 2 calls run at once, the third waits. Calling hours and retries are respected |
| G5 ☐ | After the call | Open the call | The transcript, summary, lead score, extracted answers (verified or needs-clarification) and a follow-up task all appear |
| G6 ☐ | Recording | Call page → play, then **Download** | The waveform plays. The download gives the audio file. Another workspace's user gets 404 for the same URL |
| G7 ☐ | Failover (optional) | Make the Vapi key invalid with Dograh set up | The outbound call goes through Dograh; System status shows Vapi resting |

## H. Conversation Intelligence and Excel

| # | Test | Steps | Expect |
|---|---|---|---|
| H1 ☐ | Questionnaire | Intelligence → Questionnaires → New from template (e.g. **Course enquiry & admission**) → attach it to an agent | The fields, required flags, conditions and scoring rules are editable |
| H2 ☐ | Answers | After a call (G2), open Intelligence → Conversations → the call | Each answer has a value, the evidence quote and a status. Wrong formats (bad phone, past date) are flagged |
| H3 ☐ | Excel export | Intelligence → Exports → XLSX (or CSV) → Download | An Excel file with one row per call and one column per question |
| H4 ☐ | 🔑 Google Sheets | Intelligence → Integrations → Google Sheets → connect → sync | New rows appear in the sheet after each call |

## I. Automation and n8n

| # | Test | Steps | Expect |
|---|---|---|---|
| I1 ☐ | Outgoing webhook | Automations → Add webhook → paste an n8n Webhook node URL (or webhook.site) → pick events (`call.started`, `call.completed`, `call.failed`, `answer.extracted`, `answer.verified`, `lead.qualified`…) → **Send test** | n8n receives JSON with an `X-MultiVoice-Signature` header. The logs show "delivered" or the retry status |
| I2 ☐ | Incoming API (n8n → app) | Developers → create an API token (write). In n8n, use an HTTP Request node → `POST /api/v1/contacts` with `Authorization: Bearer <token>` | The contact is created or updated in the right workspace only |
| I3 ☐ | Start a call from n8n | `POST /api/v1/calls` `{ "contactId": "…" }` | `queued` or `started`. With no consent or a DNC entry it returns `refused` with the reason. An expired trial returns 402 |
| I4 ☐ | Callback | `POST /api/v1/contacts/<id>/callback` `{ "at": "2026-12-01T10:00:00+05:30" }` | A callback task appears in Follow-ups |
| I5 ☐ | Read-only token | Use a read-only token for a POST | 403 |

## J. CRM, leads, dashboard

| # | Test | Steps | Expect |
|---|---|---|---|
| J1 ☐ | Contacts import | Contacts → Import CSV (name, phone, consent) | Rows are added and phone numbers normalised to +91…. Numbers already in the workspace and invalid rows are skipped and counted |
| J2 ☐ | CRM and Leads | Open CRM and Leads after some calls | Hot, warm and cold counts; filter by agent or score |
| J3 ☐ | Overview | Overview → Today / 7 days / 30 days | The KPIs and the change against the previous period update |
| J4 ☐ | Analytics | Analytics | The charts show inbound and outbound split by agent |
| J5 ☐ | DNC | Add a number to DNC, then try to call it | Refused |

## K. Billing

| # | Test | Steps | Expect |
|---|---|---|---|
| K1 ☐ | Trial | A new workspace's Billing page | It shows 14 days left. The trial chip appears on Overview and Billing only |
| K2 ☐ | 🔑 Razorpay test | Billing → choose Growth → Razorpay (test card / UPI `success@razorpay`) | Status becomes active. A BillingEvent is stored |
| K3 ☐ | 🔑 Stripe test | Billing → Stripe → card `4242 4242 4242 4242` | Status becomes active |
| K4 ☐ | Expiry | (dev) set `trialEndsAt` in the past | A red notice appears. The dialer, Connect and integrations stop; the data is kept and readable |

## L. Automated checks (run before every release)

```bash
npx tsc --noEmit
```
```bash
npm run lint
```
```bash
npx vitest run
```
```bash
npm run build
```
All four must pass. The real-database tests need `DATABASE_URL` pointing to a **test** database, never production.
