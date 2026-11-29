import { breadcrumb, pageMetadata } from "@/lib/seo";
import { Cta, JsonLd, PageHero, Related, SiteFooter, SiteHeader } from "../_ui";

export const dynamic = "force-static";
export const metadata = pageMetadata("faq");

const GROUPS: { title: string; items: [string, string][] }[] = [
  {
    title: "Getting started",
    items: [
      ["How long does setup take?", "Minutes. Create your workspace, pick an industry agent, upload a first document and talk to it in the browser. There are no API keys, provider accounts or servers to set up."],
      ["Do I need my own phone number or telephony account?", "No. Phone lines are included: our team connects a number to your workspace (local or toll-free, depending on your country). You only choose which agent answers it."],
      ["Can I try it without a phone?", "Yes. The portal has a browser test call that uses your laptop microphone and saves the conversation like a real call, marked as a test."],
    ],
  },
  {
    title: "Costs",
    items: [
      ["What does a call cost?", "One simple per-minute price, shown on the Pricing page, covering the phone line, the voice and the AI. Calls are charged from your prepaid wallet, and every call shows exactly what it cost."],
      ["Is there a monthly fee?", "No. There is no subscription: recharge your wallet with UPI, a card or netbanking and pay only for talk time. Unanswered calls and failed dials are free."],
      ["Is there a free way to try it?", "Yes. New workspaces get welcome credit for real test calls, and anyone can chat with the demo agents on this website without an account."],
    ],
  },
  {
    title: "Knowledge and answers",
    items: [
      ["How large can uploaded documents be?", "Large PDFs are read page by page in your browser and only the text is sent, so manuals with hundreds of pages work. Scanned images without selectable text cannot be read."],
      ["What if the answer is not in my documents?", "For questions about your business the agent says the team will confirm and creates a follow-up; it does not invent prices or policies. Simple general-knowledge questions get a short factual reply."],
      ["Which languages are supported?", "English, Hindi and Hinglish out of the box, with natural Indian voices. The agent follows the caller when they switch language. Need another language? Our team can add a custom voice."],
    ],
  },
  {
    title: "Reliability and limits",
    items: [
      ["How many calls can run at once?", "Several at the same time. You set the line limit for outbound campaigns in Settings, and the dialer never exceeds it."],
      ["What happens if my wallet runs low?", "You get a low-balance email first. When the balance runs out, new calls pause — your agents, contacts and recordings stay safe — and calling resumes the moment you recharge."],
      ["Will customers be called at night?", "No. The dialer only works inside the calling window you set, in your business time zone."],
    ],
  },
];

export default function FaqPage() {
  const all = GROUPS.flatMap((g) => g.items);
  return (
    <>
      <JsonLd
        data={[
          { "@context": "https://schema.org", "@type": "FAQPage", mainEntity: all.map(([q, a]) => ({ "@type": "Question", name: q, acceptedAnswer: { "@type": "Answer", text: a } })) },
          breadcrumb("faq"),
        ]}
      />
      <SiteHeader current="faq" />
      <main>
        <PageHero eyebrow="FAQ" title="Questions people ask before switching on an AI phone agent" intro="Short, practical answers about setup, money, knowledge, reliability and compliance. Anything missing? Sign in and ask your account admin." />
        <div className="mx-auto max-w-4xl space-y-8 px-4 pb-6 sm:px-6">
          {GROUPS.map((g) => (
            <section key={g.title}>
              <h2 className="text-xl font-bold tracking-[-0.02em]">{g.title}</h2>
              <div className="mt-3 space-y-3">
                {g.items.map(([q, a]) => (
                  <details key={q} className="glass group rounded-xl px-5 py-4">
                    <summary className="flex cursor-pointer items-center justify-between gap-4 font-bold">{q}<span className="text-xl text-primary transition-transform group-open:rotate-45">+</span></summary>
                    <p className="mt-2 text-sm leading-relaxed text-muted">{a}</p>
                  </details>
                ))}
              </div>
            </section>
          ))}
        </div>
        <Related keys={["inbound", "outbound", "integrations"]} />
        <Cta title="Still deciding?" body="Place a browser test call and judge the voice and the answers yourself." />
      </main>
      <SiteFooter />
    </>
  );
}
