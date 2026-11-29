# Connecting Vapi + Twilio (per workspace)

Every workspace uses **its own** Vapi and Twilio accounts. Keys are pasted in the portal and stored
encrypted; nothing is shared between workspaces.

## 1. Get the keys
| Where | What |
|---|---|
| dashboard.vapi.ai → API Keys | **Private** key and **Public** key |
| console.twilio.com → Account info | Account SID and Auth Token |
| console.twilio.com → Phone Numbers → Buy a number (Voice) | your number, e.g. `+14155550123` |

Add credit in Vapi (calls) and Twilio (number rent + minutes). A Twilio **trial** account can only call
verified numbers and plays a trial message first. For calls to India, allow India in Twilio → Voice →
Geo permissions.

## 2. Paste them in the portal
Sign in as the workspace **Owner/Admin** → **Settings → Integrations**:
- Vapi private key, Vapi public key
- Twilio Account SID, Auth Token, your Twilio number(s)
- Save.

## 3. Set up your agents
**Agents** page: every workspace starts with one agent (from the industry chosen at sign-up). Add more from
an industry template (Real estate, Travel, Clinic, Home services, Field service, Marketing, General) — e.g. one
agent per department or brand. For each agent set: name, caller language, voice and speed, AI model, an optional
hand-over number, extra instructions and **its own Twilio number(s)**. Open "Preview this agent's instructions"
to read exactly what it is told.

- A number belongs to one agent: calls to it are answered by that agent.
- The **default** agent answers any other number and calls contacts that have no agent assigned.
- Knowledge documents are shared by all agents, or uploaded "Only <agent>" for one agent.
- Contacts can be assigned to an agent (Contacts → Details, or when adding / importing); "Call now" can pick one.

Making the voice sound human:
- **Default: Natural (Vapi) voice "Naina"** (female) or **"Sagar"** (male) — Indian-accented, voice version 2,
  English + Hindi. No extra account needed (billed by Vapi).
- **ElevenLabs** (most expressive): pick an Indian/Hindi voice in the ElevenLabs Voice Library, paste its id, model
  **v3 Conversational** (most human) or **Flash v2.5** (fastest).
- **Cartesia Sonic 3.6**: paste a Cartesia voice id; Hindi is set automatically for Hindi/Hinglish agents.
- **Azure (standard)**: very clear but less natural; use only if the others are not available.
- Keep "Soft office ambience" on for phone calls: callers hear a real front desk, not studio silence.
- The agent's instructions already make it talk like a person (short replies, "जी बिल्कुल", everyday Hinglish).
  Add your own tone in "Extra instructions" (e.g. "friendly and a little casual").
- Sarvam (Bulbul) voices are not built into Vapi: they need a separate bridge server (custom voice). Not included.

## 4. Connect
Press **Connect all agents** (Agents page) or **Connect / update Vapi** on one agent. It creates or updates, in
your Vapi account:
1. the 7 tools (knowledge search, lead details, booking, callback, follow-up, Do-Not-Call, outcome), once,
   pointing at your workspace's webhook `https://YOUR-APP/api/hooks/<your key>/vapi` with your secret;
2. one assistant per agent (its industry prompt, voice, Deepgram Nova-3 transcription, denoising, turn-taking);
3. each agent's Twilio numbers, imported into Vapi and answered by that agent's assistant.

Press it again after any change to an agent. Then use **Test call** (pick the agent) and call each number.

## Website demo with a live AI voice (optional, platform owner only)
The `/demo` page always works in instant mode (no keys). To add the **live AI voice call** there:
1. In the owner workspace (the one created by `npm run db:seed`), add an agent per industry you want to show.
2. On each agent: **Use in website demo**, then **Connect / update Vapi**. Save your Vapi **public** key.
3. In the Vapi dashboard, restrict the public key to your website's domain and to these assistants, and keep a
   low credit limit: anyone on the website can start a (3-minute) call.

## Dograh as a backup
See docs/DOGRAH-SETUP.md. In Settings → Integrations add the Dograh key and agent UUID; with "Route
inbound calls through this app" on, Connect points your Twilio numbers at the failover router.

## Troubleshooting
| Symptom | Check |
|---|---|
| "APP_URL must be the public https address" | Deploy first; Vapi cannot reach localhost |
| "Twilio refused the Account SID / Auth Token" | Copy both again from the same Twilio account |
| Calls never appear in the portal | Press Connect again (it re-sends the webhook secret); Vercel logs show 401? |
| Agent says "the system could not do that" | Vercel logs `[vapi tool]` lines |
| Call now: "Vapi 400 …" | Number not imported (Connect), or the destination country is blocked in Twilio |
