# Deploy (Supabase + Vercel)

## 1. Supabase
1. supabase.com → New project (choose a region near your callers). Save the database password.
2. **Connect → ORMs → Prisma**: copy the two URLs (6543 = `DATABASE_URL`, 5432 = `DIRECT_URL`).

## 2. On your computer (once)
```bash
npm install
npm run setup
```
`setup` asks for the two URLs and the password, writes `.env` with fresh secrets
(`AUTH_SECRET`, `ENCRYPTION_KEY`, `CRON_SECRET`, admin password), creates the tables, locks
them against Supabase's public API (RLS) and creates your own workspace and admin user. It prints the admin password once.

Try it locally: `npm run dev` → http://localhost:3000/login. Others create their workspaces at /signup.

## 3. GitHub + Vercel
1. Push the folder to a **private** GitHub repo (`.env` is ignored and never uploaded).
2. vercel.com → *Add New → Project* → import the repo. Framework: Next.js (auto).
3. **Environment Variables** (copy from `.env`, never into chat or email):
   `DATABASE_URL`, `DIRECT_URL`, `AUTH_SECRET`, `ENCRYPTION_KEY`, `CRON_SECRET`, `APP_URL` (your https
   address, e.g. https://multivoice.vercel.app), `SIGNUP_MODE` (open / closed), and optionally
   `RESEND_API_KEY` + `EMAIL_FROM` for password-reset e-mails.
   Provider keys are NOT needed here: each workspace pastes its own in Settings → Integrations.
4. Deploy. The build runs `prisma migrate deploy` and the RLS script, so later schema updates apply themselves.

`vercel.json` sets the region to Mumbai (`bom1`); change it to the region nearest to your Supabase project.

## 4. Twilio + Vapi
Sign in → Settings → Integrations → paste your Vapi and Twilio keys → **Connect / update Vapi**
(docs/VAPI-SETUP.md). Every other business that signs up does the same in its own workspace.

## 5. Automatic outbound calling (dialer)
The dialer runs when `/api/dialer/tick` is called with `Authorization: Bearer CRON_SECRET`.
- **Vercel Hobby**: the cron in `vercel.json` runs once a day. For every-minute calling use a free
  scheduler such as cron-job.org: URL `https://YOUR-APP/api/dialer/tick`, header
  `Authorization: Bearer <CRON_SECRET>`, every 1 minute.
- **Vercel Pro**: change the schedule in `vercel.json` to `"* * * * *"`.
- Or open **Campaigns** and press *Start live dialing* (runs while the tab is open).

Each tick respects consent, Do-Not-Call, calling hours (Settings time zone), max attempts, retry gap,
the number of simultaneous calls and the monthly budget.

## Updating
Replace the files (keep `.env`), commit and push. Vercel builds and migrates automatically.
The 29 Nov update (`20261129100000_agents`) moves each workspace's agent settings into a "Main agent" and links
existing calls to it — nothing is lost. After deploying, press **Connect all agents** once on the Agents page.

## Health check
`GET /api/health` returns `{"ok":true}` when the database is reachable (for UptimeRobot etc.).
