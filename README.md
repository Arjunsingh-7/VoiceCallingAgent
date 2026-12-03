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
