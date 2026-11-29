import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { requireUser } from "@/lib/auth/guard";
import { prisma } from "@/lib/db";
import { INDUSTRIES, INDUSTRY_IDS } from "@/lib/industries";
import { ADMINS } from "@/lib/roles";
import { Card, PageTitle } from "../_components/ui";
import { WelcomeForm } from "./WelcomeForm";

export const metadata: Metadata = { title: "Welcome" };

/** First sign-in: choose what the first agent does (sign-up itself is the same for every business). */
export default async function WelcomePage() {
  const user = await requireUser(ADMINS);
  const org = await prisma.organization.findUnique({ where: { id: user.orgId }, select: { industry: true, setupDone: true } });
  if (org?.setupDone) redirect("/app/agents");
  const order = [...INDUSTRY_IDS.filter((i) => i !== "general"), "general" as const];
  return (
    <>
      <PageTitle eyebrow="Welcome" title={`Hi ${user.name.split(" ")[0]}, what should your first agent do?`} sub="Pick the closest match. Your agent gets the right questions, booking rules and a starter FAQ for it. You can change it, or add agents for other work, at any time." />
      <Card>
        <WelcomeForm initial={org?.industry && org.industry !== "general" ? org.industry : ""} industries={order.map((id) => ({ id, name: INDUSTRIES[id].name, tagline: INDUSTRIES[id].tagline, agentName: INDUSTRIES[id].agentName }))} />
      </Card>
    </>
  );
}
