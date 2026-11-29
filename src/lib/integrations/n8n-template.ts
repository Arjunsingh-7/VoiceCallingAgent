/**
 * Ready-to-import n8n workflows (Integrations → "Download n8n workflow"). The app address is filled in;
 * the signing secret is never put in the file: the user pastes it into the "Sign body" node.
 *
 * calls-to-sheet: Webhook → HMAC of `${timestamp}.${body}` (same as signBody) → verify + one row per call →
 * Google Sheets "append or update" keyed by Call ID (so a re-analysed call updates its row).
 * lead-to-call:   trigger → lead details → POST /api/v1/contacts → POST /api/v1/calls (mode "now").
 */

const ROW_CODE = (appUrl: string) => `// 1) Reject anything not signed by MultiVoice. 2) Turn the call into one spreadsheet row.
const APP_URL = ${JSON.stringify(appUrl)};
const rows = [];
for (const item of $input.all()) {
  const j = item.json, h = j.headers || {};
  const signed = ('sha256=' + j.expectedSignature) === h['x-multivoice-signature'];
  const fresh = Math.abs(Date.now() / 1000 - Number(h['x-multivoice-timestamp'])) <= 300;
  if (!signed || !fresh) throw new Error('Invalid MultiVoice signature (wrong secret, or older than 5 minutes)');
  const b = j.body || {};
  if (b.event === 'integration.test') { rows.push({ json: { 'Call ID': 'TEST', 'Date': b.occurredAt, 'Summary': b.data?.message ?? 'Test' } }); continue; }
  const c = b.data?.conversation;
  if (!c) continue;
  const call = c.call || {}, a = c.analysis || {};
  const answers = Object.entries(c.answers || {}).map(([k, v]) => k + ': ' + (v.display ?? v.value ?? '')).join(' | ');
  rows.push({ json: {
    'Call ID': call.id, 'Date': call.startedAt, 'Direction': call.direction, 'Status': call.status,
    'Test call': call.isTest ? 'yes' : 'no', 'Duration (s)': call.durationSec ?? '',
    'Agent': c.agent?.name ?? '', 'Contact': c.contact?.name ?? '',
    'Phone': c.contact?.phone ?? call.toNumber ?? call.fromNumber ?? '', 'Email': c.contact?.email ?? '',
    'Lead status': a.leadStatus ?? '', 'Lead score': a.leadScore ?? '', 'Interest': a.interestLevel ?? '',
    'Follow-up needed': a.followUpRequired ? 'yes' : 'no', 'Next action': a.nextAction ?? '',
    'Summary': a.summary ?? '', 'Answers': answers,
    'Call link': APP_URL + call.portalPath, 'Recording link': call.recordingPath ? APP_URL + call.recordingPath : '',
  } });
}
return rows;`;

export const SHEET_COLUMNS = [
  "Call ID", "Date", "Direction", "Status", "Test call", "Duration (s)", "Agent", "Contact", "Phone", "Email",
  "Lead status", "Lead score", "Interest", "Follow-up needed", "Next action", "Summary", "Answers", "Call link", "Recording link",
];

const link = (from: string, to: string) => ({ [from]: { main: [[{ node: to, type: "main", index: 0 }]] } });

export function callsToSheetWorkflow(appUrl: string) {
  return {
    name: "MultiVoice → Google Sheet (one row per call)",
    nodes: [
      { parameters: { httpMethod: "POST", path: "multivoice-calls", responseMode: "onReceived", options: {} }, name: "MultiVoice webhook", type: "n8n-nodes-base.webhook", typeVersion: 2, position: [0, 0], webhookId: "multivoice-calls" },
      {
        parameters: { action: "hmac", type: "SHA256", value: "={{ $json.headers['x-multivoice-timestamp'] + '.' + JSON.stringify($json.body) }}", dataPropertyName: "expectedSignature", secret: "PASTE_YOUR_MULTIVOICE_SIGNING_SECRET", encoding: "hex" },
        name: "Sign body (HMAC)", type: "n8n-nodes-base.crypto", typeVersion: 1, position: [240, 0],
      },
      { parameters: { jsCode: ROW_CODE(appUrl) }, name: "Verify + build row", type: "n8n-nodes-base.code", typeVersion: 2, position: [480, 0] },
      {
        parameters: {
          operation: "appendOrUpdate",
          documentId: { __rl: true, value: "", mode: "url" },
          sheetName: { __rl: true, value: "gid=0", mode: "list", cachedResultName: "Sheet1" },
          columns: { mappingMode: "autoMapInputData", value: {}, matchingColumns: ["Call ID"], schema: [] },
          options: {},
        },
        name: "Google Sheet: add or update row", type: "n8n-nodes-base.googleSheets", typeVersion: 4.5, position: [720, 0],
      },
    ],
    connections: { ...link("MultiVoice webhook", "Sign body (HMAC)"), ...link("Sign body (HMAC)", "Verify + build row"), ...link("Verify + build row", "Google Sheet: add or update row") },
    settings: { executionOrder: "v1" },
  };
}

export function leadToCallWorkflow(appUrl: string) {
  const http = (name: string, path: string, body: string, x: number) => ({
    parameters: { method: "POST", url: `${appUrl}${path}`, authentication: "genericCredentialType", genericAuthType: "httpHeaderAuth", sendBody: true, specifyBody: "json", jsonBody: body, options: {} },
    name, type: "n8n-nodes-base.httpRequest", typeVersion: 4.2, position: [x, 0],
  });
  return {
    name: "New lead → MultiVoice calls them",
    nodes: [
      { parameters: {}, name: "Start (swap for Form / Sheet / CRM trigger)", type: "n8n-nodes-base.manualTrigger", typeVersion: 1, position: [0, 0] },
      {
        parameters: {
          assignments: { assignments: [
            { id: "phone", name: "phone", value: "+919800000000", type: "string" },
            { id: "name", name: "name", value: "Test Lead", type: "string" },
            { id: "consent", name: "consent", value: true, type: "boolean" },
          ] },
          options: {},
        },
        name: "Lead details", type: "n8n-nodes-base.set", typeVersion: 3.4, position: [240, 0],
      },
      http("Add / update contact", "/api/v1/contacts", "={{ JSON.stringify({ phone: $json.phone, name: $json.name, consent: $json.consent, source: 'n8n' }) }}", 480),
      http("Call now", "/api/v1/calls", "={{ JSON.stringify({ phone: $('Lead details').item.json.phone, mode: 'now' }) }}", 720),
    ],
    connections: { ...link("Start (swap for Form / Sheet / CRM trigger)", "Lead details"), ...link("Lead details", "Add / update contact"), ...link("Add / update contact", "Call now") },
    settings: { executionOrder: "v1" },
  };
}
