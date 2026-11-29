import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowRight, CheckCircle2, Mic, XCircle } from "lucide-react";
import { INDUSTRIES } from "@/lib/industries";
import { siteUrl } from "@/lib/site";
import { SOLUTIONS, solutionBySlug } from "@/lib/solutions";
import { JsonLd, SiteFooter, SiteHeader } from "../../_ui";

export const dynamic = "force-static";
export const dynamicParams = false;
export const generateStaticParams = () => SOLUTIONS.map((s) => ({ slug: s.slug }));

export async function generateMetadata({ params }: { params: Promise<{ slug: string }> }): Promise<Metadata> {
  const s = solutionBySlug((await params).slug);
  if (!s) return {};
  const path = `/solutions/${s.slug}`;
  return {
    title: { absolute: s.title },
    description: s.description,
    keywords: s.keywords,
    alternates: { canonical: path },
    openGraph: { type: "website", siteName: "MultiVoice", url: path, title: s.title, description: s.description, images: [{ url: "/opengraph-image", width: 1200, height: 630, alt: s.h1 }] },
    twitter: { card: "summary_large_image", title: s.title, description: s.description, images: ["/opengraph-image"] },
  };
}

export default async function SolutionPage({ params }: { params: Promise<{ slug: string }> }) {
  const s = solutionBySlug((await params).slug);
  if (!s) notFound();
  const ind = INDUSTRIES[s.industry];
  const site = siteUrl();
  const url = `${site}/solutions/${s.slug}`;
  return (
    <>
      <JsonLd
        data={[
          { "@context": "https://schema.org", "@type": "Service", name: s.h1, serviceType: `AI voice agent for ${ind.name.toLowerCase()}`, provider: { "@type": "Organization", name: "MultiVoice", url: site }, url, description: s.description, areaServed: "Worldwide" },
          { "@context": "https://schema.org", "@type": "FAQPage", mainEntity: s.faqs.map(([q, a]) => ({ "@type": "Question", name: q, acceptedAnswer: { "@type": "Answer", text: a } })) },
          { "@context": "https://schema.org", "@type": "BreadcrumbList", itemListElement: [{ "@type": "ListItem", position: 1, name: "Home", item: `${site}/` }, { "@type": "ListItem", position: 2, name: "Solutions", item: `${site}/solutions` }, { "@type": "ListItem", position: 3, name: s.nav, item: url }] },
        ]}
      />
      <SiteHeader current="solutions" />
      <main>
        <section className="bg-night text-white">
          <div className="mx-auto grid max-w-6xl items-center gap-10 px-4 pb-16 pt-12 sm:px-6 md:pt-16 lg:grid-cols-[1.1fr_1fr]">
            <div>
              <nav aria-label="Breadcrumb" className="text-xs font-semibold text-night-text"><Link href="/solutions" className="hover:text-accent">Solutions</Link> / {s.nav}</nav>
              <h1 className="mt-4 text-[2.1rem] font-bold leading-[1.1] tracking-[-0.035em] text-white sm:text-[2.8rem]">{s.h1}</h1>
              <p className="mt-5 max-w-xl text-[1.05rem] leading-relaxed text-night-text">{s.intro}</p>
              <div className="mt-8 flex flex-wrap gap-3">
                <Link href={`/signup?industry=${s.industry}`} className="btn btn-lg">Create my {s.agentLabel} agent <ArrowRight size={17} /></Link>
                <Link href={`/demo?industry=${s.industry}`} className="btn btn-lg btn-outline-white"><Mic size={17} /> Talk to the demo agent</Link>
              </div>
            </div>
            <div className="rounded-xl border border-white/10 bg-night-2 p-5 sm:p-6">
              <p className="text-xs font-bold uppercase tracking-[0.16em] text-accent">Sample call · {ind.agentName}</p>
              <ol className="mt-4 space-y-2.5 text-sm">
                {s.conversation.map((m, i) => (
                  <li key={i} className={m.who === "caller" ? "ml-auto max-w-[85%] rounded-xl rounded-br-md bg-primary px-4 py-2.5 text-white" : "max-w-[90%] rounded-xl rounded-bl-md bg-white/10 px-4 py-2.5 text-white"}>{m.text}</li>
                ))}
              </ol>
            </div>
          </div>
        </section>

        <section className="bg-white py-16">
          <div className="mx-auto grid max-w-6xl gap-10 px-4 sm:px-6 lg:grid-cols-[1fr_1.4fr]">
            <div>
              <h2 className="text-2xl font-bold tracking-[-0.03em] text-ink sm:text-3xl">The problem it solves</h2>
              <ul className="mt-6 space-y-3">
                {s.pains.map((p) => <li key={p} className="flex gap-3 text-ink-2"><XCircle size={20} className="mt-0.5 shrink-0 text-rose-500" /> {p}</li>)}
              </ul>
            </div>
            <div className="grid gap-4 sm:grid-cols-3 lg:grid-cols-1">
              {s.outcomes.map((o) => (
                <div key={o.title} className="rounded-xl border border-line bg-white p-5">
                  <p className="flex items-center gap-2 font-bold text-ink"><CheckCircle2 size={18} className="text-primary" /> {o.title}</p>
                  <p className="mt-1.5 text-sm leading-relaxed text-muted">{o.body}</p>
                </div>
              ))}
            </div>
          </div>
        </section>

        <section className="bg-canvas py-16">
          <div className="mx-auto max-w-6xl px-4 sm:px-6">
            <h2 className="text-2xl font-bold tracking-[-0.03em] text-ink sm:text-3xl">What the agent records on every call</h2>
            <div className="mt-8 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
              {ind.collect.map((f) => (
                <div key={f.key} className="rounded-xl border border-line bg-white px-5 py-4">
                  <p className="font-bold text-ink">{f.label}</p>
                  <p className="mt-1 text-sm text-muted">{f.hint}</p>
                </div>
              ))}
              <div className="rounded-xl border border-line bg-white px-5 py-4">
                <p className="font-bold text-ink">{ind.bookingLabel}</p>
                <p className="mt-1 text-sm text-muted">Date and time agreed on the call, on your appointment board</p>
              </div>
            </div>
          </div>
        </section>

        <section className="bg-white py-16">
          <div className="mx-auto max-w-3xl px-4 sm:px-6">
            <h2 className="text-2xl font-bold tracking-[-0.03em] text-ink sm:text-3xl">Questions {s.nav.toLowerCase()} teams ask</h2>
            <div className="mt-6 space-y-3">
              {s.faqs.map(([q, a]) => (
                <details key={q} className="group rounded-xl border border-line bg-white px-5 py-4">
                  <summary className="flex cursor-pointer items-center justify-between gap-4 font-bold text-ink">{q}<span className="text-xl text-primary transition-transform group-open:rotate-45">+</span></summary>
                  <p className="mt-2 text-sm leading-relaxed text-muted">{a}</p>
                </details>
              ))}
            </div>
            <div className="mt-10 rounded-xl bg-night px-6 py-8 text-center text-white">
              <p className="text-xl font-bold">Your {ind.name.toLowerCase()} agent, ready today</p>
              <p className="mt-2 text-sm text-white/75">{ind.agentName} arrives knowing the {ind.collect.length} details to ask for and how to book a {ind.bookingLabel.toLowerCase()}. Add your own documents and test it from your browser.</p>
              <Link href={`/signup?industry=${s.industry}`} className="btn btn-white mt-5">Start free <ArrowRight size={16} /></Link>
            </div>
          </div>
        </section>
      </main>
      <SiteFooter />
    </>
  );
}
