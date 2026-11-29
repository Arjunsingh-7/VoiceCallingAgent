import { Code2, FileSpreadsheet, MessageCircle, Sheet, Webhook, Workflow } from "lucide-react";
import { breadcrumb, pageMetadata } from "@/lib/seo";
import { Cta, FeatureGrid, JsonLd, PageHero, Prose, Related, Section, SiteFooter, SiteHeader } from "../_ui";

export const dynamic = "force-static";
export const metadata = pageMetadata("integrations");

export default function IntegrationsPage() {
  return (
    <>
      <JsonLd data={breadcrumb("integrations")} />
      <SiteHeader current="integrations" />
      <main>
        <PageHero
          eyebrow="Integrations"
          title="Every call, straight into the tools your team already uses"
          intro="The phone line, the voices and the AI are included and run by us — nothing to connect there. What you connect is where the results go: n8n, Google Sheets, Excel, your CRM or any webhook."
        />

        <Section title="Where your call data goes">
          <FeatureGrid
            items={[
              { icon: Workflow, title: "n8n automations", body: "A signed event for every call: started, completed, failed, lead qualified, appointment booked. Ready-made workflows to download from the portal." },
              { icon: Sheet, title: "Google Sheets", body: "One row per call — answers, lead score, summary, recording link — updated in place when a call is analysed again." },
              { icon: FileSpreadsheet, title: "Excel & CSV exports", body: "Download contacts, calls and every extracted answer with filters for dates, agents and lead status." },
              { icon: Webhook, title: "Webhooks", body: "Send events to Zapier, Make, your own server or CRM. Every delivery is HMAC-signed, retried and logged." },
              { icon: Code2, title: "REST API", body: "Push new leads in, ask for calls, read conversations and answers. Workspace tokens with read or read-write scope." },
              { icon: MessageCircle, title: "WhatsApp, email & CRM", body: "Through n8n: message the caller after the call, alert your sales team, or create the lead in HubSpot, Zoho or Salesforce." },
            ]}
          />
        </Section>

        <Section title="What is already included">
          <Prose>
            <p>You do not sign up with any voice, telephony or AI provider. Each workspace gets:</p>
            <ul>
              <li>A phone line set up by our team, answered by the agent you choose.</li>
              <li>Natural Indian and international voices, in English, Hindi and Hinglish.</li>
              <li>The conversational AI, speech recognition, call recording and transcripts.</li>
              <li>Automatic failover behind the scenes, so calls keep flowing if one of our systems has a bad day.</li>
            </ul>
            <p>Calls are paid per minute from your prepaid wallet; there are no API keys to manage and nothing to renew.</p>
          </Prose>
        </Section>

        <Section title="Incoming leads → automatic calls" lead="A website form, a Facebook lead or a new row in a sheet can ask MultiVoice to call the person — with the same consent, Do-Not-Call and calling-hour rules as the dialer.">
          <div className="glass rounded-xl p-6 font-mono text-[0.8rem] leading-7 text-ink-2">
            <p>POST /api/v1/contacts → add or update the lead (with consent)</p>
            <p>POST /api/v1/calls → call now, or queue for the next calling window</p>
            <p>Event call.completed → answers, score and recording to n8n / Sheets</p>
          </div>
        </Section>

        <Related keys={["outbound", "security", "faq"]} />
        <Cta title="Connect your first workflow in minutes" body="Create a workspace, make a test call and watch it arrive in your sheet." />
      </main>
      <SiteFooter />
    </>
  );
}
