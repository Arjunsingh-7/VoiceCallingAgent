# MultiVoice — Open-Source AI Voice Calling & CRM Platform

**MultiVoice** is a multi-tenant AI voice agent SaaS platform for **inbound and outbound calling**, **live WebRTC browser test calls**, **knowledge-base Q&A**, **appointment/consultation booking**, and **prepaid wallet billing** — built with **Next.js 15, TypeScript, Prisma, PostgreSQL (Supabase), Vapi, Sarvam AI, and Twilio/SIP**.

---

## System Architecture

```mermaid
flowchart TB
    subgraph Client["Web & Telephony Channels"]
        U["Workspace Portal (/app)"]
        T["Browser Test Call (WebRTC)"]
        PH["Phone Calls (+91 / Global via Twilio & SIP)"]
    end

    subgraph Core["Next.js App Router Backend"]
        AUTH["Auth & RBAC (Google OAuth, TOTP MFA, Session Guard)"]
        TENANT["Tenant Isolation (Prisma forOrg + Postgres RLS)"]
        DIALER["Outbound Dialer & Provider Failover (Vapi / Dograh)"]
        TOOLS["AI Tools & Webhooks (Knowledge, Booking, CRM)"]
        WALLET["Prepaid Wallet & Billing (Razorpay / Stripe)"]
        ADMIN["Platform Super Admin (/app/admin)"]
    end

    subgraph Infra["Voice, AI & Data"]
        VAPI["Vapi / Dograh / Sarvam AI"]
        DB["PostgreSQL (Supabase)"]
        AUTO["Google Sheets / n8n / Webhooks"]
    end

    U --> AUTH --> TENANT --> DB
    T --> TOOLS
    PH --> VAPI --> TOOLS
    DIALER --> VAPI
    TOOLS --> DB
    TOOLS --> AUTO
    WALLET --> DB
    ADMIN --> DB
```

---


## 1. Platform Super Admin Workflow (`/app/admin`)

The **Platform Super Admin** (`usePlatformKeys` workspace) operates the SaaS backend across all customer workspaces while keeping customer conversations private:

- **Provider & Telephony Control**: Manage encrypted API keys for Vapi, Dograh, LLMs (OpenAI, Gemini, Claude, Groq, OpenRouter), and speech providers (Sarvam, ElevenLabs, Deepgram), and provision Twilio, Vonage, Telnyx, or Indian SIP trunks (Exotel, Tata Smartflo, Plivo).
- **Commercials & Margin**: Set global per-minute pricing, welcome credits, and GST rules, adjust individual workspace wallets, and track monthly gross margin (call revenue minus provider cost).
- **Privacy-Safe Operations**: Monitor 24h/7d/30d active users and failed sign-ins, reply to workspace support tickets, and debug scrubbed backend faults (`OpsEvent`) without ever accessing customer phone numbers, transcripts, or recordings.

```mermaid
flowchart TD
    SA["Platform Super Admin"] --> KEYS["Provider Keys (/app/connections)"]
    KEYS -->|"Vapi, Dograh, LLMs, Sarvam"| WS["Workspace Control (/app/admin/workspaces)"]

    WS -->|"Assign LLM & Voice"| SYNC["Activate Agents"]
    WS -->|"Provision +91 SIP / Twilio"| NUM["Phone Numbers"]
    WS -->|"Adjust Balance / Custom Rate"| BILL["Pricing & Margin (/app/admin/pricing)"]

    SA --> MON["Monitoring & Support"]
    MON -->|"Active Users & Failed Logins"| LOGINS["Login Metrics (/app/admin)"]
    MON -->|"Scrubbed Faults (No PII)"| HEALTH["Support & Health (/app/admin/health)"]
    MON -->|"Reply & Resolve"| TKT["Support Tickets (/app/admin/support)"]
```

---

## 2. Customer / Client Workflow (`/app`)

Each **Customer Workspace** gets an isolated, white-labeled AI voice CRM scoped by `forOrg()` and PostgreSQL Row-Level Security (RLS):

- **Fast Setup & Testing**: Sign up with a welcome credit, pick an industry template (Real Estate, Healthcare, Travel, etc.), upload FAQs/PDFs/DOCX into the Knowledge Base, and test live over WebRTC in the browser.
- **24/7 Inbound & Outbound Calling**: Handle incoming customer inquiries, run scheduled outbound campaigns, book appointments and consultations during live calls, or warm-transfer callers to human teams.
- **CRM, Automations & Wallet**: Track leads, transcripts, recordings, and structured post-call extractions, sync results to Google Sheets/n8n/webhooks, and recharge prepaid minutes via Razorpay or Stripe.

```mermaid
flowchart TD
    U["Customer Sign-Up / Login"] -->|"Welcome Credit + Industry Template"| KB["Train Agent (/app/knowledge)"]
    KB -->|"Upload FAQ / PDF / DOCX"| AGT["Customize Agent (/app/agents)"]
    AGT --> TEST["Browser Test Call (/app/test-call)"]

    TEST -->|"Ready for Live Traffic"| CALLS["Inbound & Outbound Calls"]
    CALLS -->|"Inbound Caller"| AI["AI Agent + Search Knowledge + Warm Transfer"]
    CALLS -->|"Outbound Campaigns (/app/campaigns)"| AI

    AI -->|"Saves Automatically"| CRM["CRM: Leads, Appointments & Consultations"]
    AI -->|"Webhook / Sheets / n8n"| AUTO["Automations (/app/automations)"]
    AI -->|"Per-Minute Deduction"| WAL["Wallet & Billing (/app/billing)"]
    WAL -->|"Razorpay / Stripe Recharge"| CALLS
```

## Key Capabilities

- **Multi-Tenant Isolation**: Strict `forOrg()` Prisma query scoping + PostgreSQL Row-Level Security (`prisma/rls.sql`) and RBAC (`SUPER_ADMIN`, `MANAGER`, `AGENT`, `VIEWER`).
- **Voice & Telephony**: Inbound/outbound AI calling, live call monitoring, recordings, transcripts, and provider failover with Twilio, Vonage, Telnyx, and SIP trunks (Exotel, Plivo, Tata Smartflo).
- **AI & Knowledge Base**: Upload FAQs/PDFs/DOCX for real-time retrieval, customizable agent personas, and live human call transfers.
- **CRM & Conversation Intelligence**: Contacts, leads, follow-ups, appointments, consultations, structured post-call extraction, and XLSX/CSV exports.
- **Prepaid Wallet & Admin Console**: Per-minute wallet billing via HMAC-verified Razorpay/Stripe webhooks, plus a privacy-scrubbed Super Admin console for margin tracking, health/fault logs, login metrics, and support tickets.

---

## Contributing

Contributions are welcome! Whether it's new telephony adapters, UI/UX improvements, test coverage, or bug fixes:

1. **Fork** the repository and create a feature branch (`git checkout -b feat/your-feature`).
2. **Copy `.env.example` to `.env`** and configure your PostgreSQL `DATABASE_URL` & `DIRECT_URL`.
3. **Run setup & checks**:
   ```bash
   npm install
   npx prisma generate
   npm run typecheck
   npm test
   ```
4. **Open a Pull Request** describing what changed and how you tested it.
