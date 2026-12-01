import type { Metadata } from "next";
import Image from "next/image";
import Link from "@/components/PortalLink";
import { Bot, BookOpen, CheckCircle2, CircleDashed, ExternalLink } from "lucide-react";
import { requirePlatformAdmin } from "@/lib/auth/platform";
import { demoAgentStatus } from "@/lib/demo-agents";
import { DEMO_BRANDS } from "@/lib/demo-content";
import { industryOf } from "@/lib/industries";
import { loadOrg } from "@/lib/org";
import { ActionForm } from "../../_components/ActionForm";
import { Badge, Card, CardHeader, PageTitle } from "../../_components/ui";
import { installDemoBots } from "./actions";

export const metadata: Metadata = { title: "Website demo bots" };
export const dynamic = "force-dynamic";

/** The /demo bots (one example brand per industry), saved as permanent agents in the platform owner's workspace. */
export default async function DemoBotsPage() {
  const admin = await requirePlatformAdmin();
  const org = await loadOrg(admin.orgId);
  const rows = org ? await demoAgentStatus(org) : [];
  const saved = rows.filter((r) => r.agentId).length;
  const live = rows.filter((r) => r.connected).length;

  return (
    <>
      <PageTitle eyebrow="Platform" title="Website demo bots" sub="The example brands on the public /demo page. Saved here they are permanent agents with their own knowledge: they keep working and you can train them further at any time.">
        <Link href="/demo" className="btn btn-ghost btn-sm" target="_blank"><ExternalLink size={15} /> Open /demo</Link>
      </PageTitle>

      <Card>
        <CardHeader title="Save and train all demo bots" sub={`${saved} of ${rows.length} saved · ${live} connected to the live voice call`} icon={Bot} />
        <ActionForm action={installDemoBots} submit={saved ? "Update demo bots" : "Install demo bots permanently"} pendingText="Saving and connecting…">
          <ul className="list-disc space-y-1 pl-5 text-sm text-ink-2">
            <li>Creates one agent per brand below (only the missing ones) with its brand name, voice and its own FAQ in the knowledge base.</li>
            <li>Connects them to the voice service as permanent assistants, so the live voice call on /demo works without any temporary setup.</li>
            <li>Your changes are kept: running it again never overwrites a bot you have edited or trained.</li>
          </ul>
          <label className="mt-3 flex items-center gap-2 text-sm text-ink-2">
            <input type="checkbox" name="reset" className="h-4 w-4" /> Also restore the built-in FAQ document of every bot (your extra documents stay)
          </label>
        </ActionForm>
      </Card>

      <Card className="mt-5">
        <CardHeader title="Brands" sub="Invented example businesses with original logos. Train a bot: open it, or upload documents for it on the Knowledge page." icon={BookOpen} />
        <div className="overflow-x-auto">
          <table className="w-full min-w-[640px] text-sm">
            <thead>
              <tr className="border-b border-line text-left text-xs uppercase tracking-wider text-muted">
                <th className="py-2 pr-3">Brand</th><th className="py-2 pr-3">Agent</th><th className="py-2 pr-3">Knowledge</th><th className="py-2 pr-3">Live voice</th><th className="py-2" />
              </tr>
            </thead>
            <tbody>
              {rows.map((r) => (
                <tr key={r.industry} className="border-b border-line/60">
                  <td className="py-2.5 pr-3">
                    <span className="flex items-center gap-2.5">
                      <Image src={r.logo} alt="" width={32} height={32} unoptimized className="h-8 w-8 rounded-lg" />
                      <span>
                        <span className="block font-semibold text-ink">{r.business}</span>
                        <span className="block text-xs text-muted">{DEMO_BRANDS[r.industry].tagline}</span>
                      </span>
                    </span>
                  </td>
                  <td className="py-2.5 pr-3">{industryOf(r.industry).agentName} · {industryOf(r.industry).name}</td>
                  <td className="py-2.5 pr-3">{r.agentId ? <Badge tone={r.documents ? "green" : "amber"}>{r.documents} document{r.documents === 1 ? "" : "s"}</Badge> : <span className="text-muted">—</span>}</td>
                  <td className="py-2.5 pr-3">
                    {r.connected ? <span className="inline-flex items-center gap-1 text-emerald-700"><CheckCircle2 size={14} /> Connected</span> : <span className="inline-flex items-center gap-1 text-muted"><CircleDashed size={14} /> Not yet</span>}
                  </td>
                  <td className="py-2.5 text-right">{r.agentId && <Link href={`/app/agents/${r.agentId}`} className="font-semibold text-primary hover:underline">Open agent</Link>}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Card>
    </>
  );
}
