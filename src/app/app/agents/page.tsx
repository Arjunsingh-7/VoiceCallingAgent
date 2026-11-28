import type { Metadata } from "next";
import { Bot, CheckCircle2, Cpu } from "lucide-react";
import { requireUser } from "@/lib/auth/guard";
import { INDUSTRIES, INDUSTRY_META } from "@/lib/industries";
import { MANAGERS } from "@/lib/roles";
import { getSettings } from "@/lib/settings";
import { ActionForm } from "../_components/ActionForm";
import { Badge, Card, PageTitle } from "../_components/ui";
import { loadIndustryFaq, syncIndustryToVapi } from "../actions";
import { AgentRouterTest } from "./AgentStudio";

export const metadata: Metadata = { title: "Agents" };

export default async function AgentsPage() {
  const user = await requireUser();
  const s = await getSettings();
  const canManage = MANAGERS.includes(user.role);
  const pythonConfigured = Boolean(process.env.AI_ENGINE_URL?.trim());

  return (
    <>
      <PageTitle
        eyebrow="Multi-Agent AI"
        title="Industry Agents Studio"
        sub="Manage your 6 specialized calling agents, test automatic intent routing, and sync prompts + starter FAQs to your live voice line."
      >
        <Badge tone={pythonConfigured ? "green" : "blue"} dot>
          {pythonConfigured ? "Python ML Engine connected" : "Built-in + Render-ready"}
        </Badge>
      </PageTitle>

      <div className="mb-5">
        <AgentRouterTest />
      </div>

      <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
        {INDUSTRIES.filter((k) => k !== "GENERAL").map((key) => {
          const meta = INDUSTRY_META[key];
          const active = s.industry === key;
          return (
            <Card key={key} className={active ? "ring-2 ring-blue-400" : ""}>
              <div className="flex items-start justify-between gap-2">
                <div className="flex items-center gap-2.5">
                  <span className="grid h-10 w-10 place-items-center rounded-2xl bg-primary-soft text-primary">
                    <Bot size={20} />
                  </span>
                  <div>
                    <h2 className="text-base font-extrabold text-ink">{meta.label}</h2>
                    <p className="text-xs text-muted">{meta.tagline}</p>
                  </div>
                </div>
                {active && (
                  <Badge tone="green" dot>
                    <CheckCircle2 size={11} /> Active
                  </Badge>
                )}
              </div>

              <p className="mt-3 text-xs leading-relaxed text-ink-2">{meta.qualificationFocus}</p>

              <div className="mt-3 flex flex-wrap gap-1">
                {meta.keywords.slice(0, 5).map((kw) => (
                  <span key={kw} className="rounded-full bg-blue-50 px-2 py-0.5 text-[0.68rem] font-semibold text-primary">
                    {kw.split(":")[0]}
                  </span>
                ))}
              </div>

              {canManage && (
                <div className="mt-4 space-y-2 border-t border-blue-100/70 pt-3">
                  <ActionForm action={syncIndustryToVapi} submit={active ? "Re-sync to Voice Agent" : "Activate & Sync to Vapi"} icon={<Cpu size={14} />}>
                    <input type="hidden" name="industry" value={key} />
                    <input type="hidden" name="agentLanguage" value={s.agentLanguage} />
                  </ActionForm>
                  <ActionForm action={loadIndustryFaq} submit="Load Starter FAQ">
                    <input type="hidden" name="industry" value={key} />
                  </ActionForm>
                </div>
              )}
            </Card>
          );
        })}
      </div>
    </>
  );
}
