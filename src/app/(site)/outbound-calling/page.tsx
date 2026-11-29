import { Ban, CalendarClock, CircleDollarSign, ListRestart, Phone, ShieldCheck } from "lucide-react";
import { breadcrumb, pageMetadata } from "@/lib/seo";
import { Cta, FeatureGrid, JsonLd, PageHero, Prose, Related, Section, SiteFooter, SiteHeader } from "../_ui";

export const dynamic = "force-static";
export const metadata = pageMetadata("outbound");

export default function OutboundPage() {
  return (
    <>
      <JsonLd data={breadcrumb("outbound")} />
      <SiteHeader current="outbound" />
      <main>
        <PageHero
          eyebrow="Outbound campaigns"
          title="Work through a contact list without a call centre"
          intro="Lead lists go cold within days. The MultiVoice dialer calls each consented contact at a reasonable hour, has a natural first conversation and leaves your sales team only the people who want to talk."
        />

        <Section title="Rules the dialer follows on every round">
          <FeatureGrid
            items={[
              { icon: ShieldCheck, title: "Consent first", body: "Only contacts with a recorded consent date are called automatically; a requested callback counts as permission for that call." },
              { icon: Ban, title: "Do-Not-Call honoured", body: "A spoken ‘don’t call me again’ adds the number to the blocklist immediately, across all campaigns." },
              { icon: CalendarClock, title: "Local calling hours", body: "A calling window in your own time zone, including windows that run past midnight." },
              { icon: ListRestart, title: "Sensible retries", body: "No-answer, busy and voicemail results are retried after a gap you choose, up to a maximum number of attempts." },
              { icon: Phone, title: "Line limits", body: "Never more simultaneous calls than the line limit you set; several caller IDs are used in turn." },
              { icon: CircleDollarSign, title: "Prepaid, never overspent", body: "Calls are paid per minute from your wallet and each call is capped at what the balance covers — no surprise bills." },
            ]}
          />
        </Section>

        <Section title="Three ways to run the dialer">
          <Prose>
            <p><strong>Scheduled.</strong> The dialer runs in the background every minute inside your calling hours, with nothing for you to keep open.</p>
            <p><strong>Live dialing.</strong> Keep the campaign page open and press start: the portal triggers a round every 25 seconds and shows each result as it lands.</p>
            <p><strong>One contact now.</strong> The ‘Call now’ button on a contact places a single call immediately, still respecting the Do-Not-Call list.</p>
            <h3>What a conversation looks like</h3>
            <p>The assistant greets the contact by name, checks whether it is a good moment, and either continues, offers a later slot or ends politely. Callers who never speak are treated as unreached and retried; those who decline are not called again.</p>
            <h3>If something fails mid-campaign</h3>
            <p>If a call cannot be placed for a technical reason on our side, the contact keeps its attempt and is tried again in a later round — a glitch never uses up one of your contact’s attempts.</p>
          </Prose>
        </Section>

        <Related keys={["integrations", "security", "features"]} />
        <Cta title="Turn your lead list into conversations" body="Import a CSV, set your calling hours and press start." />
      </main>
      <SiteFooter />
    </>
  );
}
