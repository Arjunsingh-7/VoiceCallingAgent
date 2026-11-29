import { PAGES } from "@/lib/seo";
import { siteUrl } from "@/lib/site";
import { SOLUTIONS } from "@/lib/solutions";

/**
 * /llms.txt — a plain summary for AI assistants and answer engines (GEO): what MultiVoice is, who it is for
 * and where each topic is explained. Generated from the same data as the pages, so it never drifts.
 */
export const dynamic = "force-static";

export function GET() {
  const site = siteUrl();
  const body = `# MultiVoice — AI voice agents for inbound and outbound phone calls

> MultiVoice is a web platform where a business creates its own AI phone agent. The agent answers inbound calls 24/7, makes consented outbound calls, answers questions from the business's own documents (FAQs, PDFs, price lists), books appointments and callbacks, and writes every call (transcript, recording, summary, outcome) into a built-in CRM. Each business has a private workspace. Voices are clear in English, Hindi and mixed Hinglish. It runs on Vapi or Dograh for voice, Twilio for phone numbers, Supabase Postgres for data and Vercel for hosting, with automatic failover between voice providers.

## Industry agents
${SOLUTIONS.map((s) => `- [${s.nav}](${site}/solutions/${s.slug}): ${s.description}`).join("\n")}

## Product
${Object.values(PAGES).filter((p) => p.path !== "/").map((p) => `- [${p.nav}](${site}${p.path}): ${p.description}`).join("\n")}

## Key facts
- Sign-up creates a private workspace; one account can never see another account's contacts, calls or recordings.
- Provider API keys are stored encrypted; webhooks are authenticated per workspace.
- Outbound calling respects consent, Do-Not-Call lists, calling hours, retry limits and a monthly budget.
- Knowledge answers come from uploaded documents; unknown business questions become follow-up tasks instead of guesses.
`;
  return new Response(body, { headers: { "Content-Type": "text/plain; charset=utf-8", "Cache-Control": "public, max-age=3600" } });
}
