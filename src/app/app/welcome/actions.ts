"use server";

import { redirect } from "next/navigation";
import { z } from "zod";
import { defaultAgent } from "@/lib/agents";
import { audit } from "@/lib/audit";
import { requireUser } from "@/lib/auth/guard";
import { prisma } from "@/lib/db";
import { INDUSTRY_IDS, industryOf } from "@/lib/industries";
import { ingestText } from "@/lib/knowledge/search";
import { ADMINS } from "@/lib/roles";

export type WelcomeState = { error?: string } | undefined;

/**
 * Welcome step after sign-up: the owner chooses what the first agent does. The default agent takes that
 * industry's template (name, questions, booking rules) and its starter FAQ. More agents: Agents page.
 */
export async function chooseFirstAgent(_p: WelcomeState, fd: FormData): Promise<WelcomeState> {
  const user = await requireUser(ADMINS);
  const parsed = z.enum(INDUSTRY_IDS).safeParse(String(fd.get("industry") ?? ""));
  if (!parsed.success) return { error: "Choose what your first agent should do." };
  const ind = industryOf(parsed.data);
  const org = await prisma.organization.findUnique({ where: { id: user.orgId }, select: { industry: true, setupDone: true } });
  if (!org) return { error: "Workspace not found." };
  const agent = await defaultAgent({ db: user.db, industry: org.industry });
  await user.db.agent.update({ where: { id: agent.id }, data: { industry: ind.id, agentName: ind.agentName, name: `${ind.name} agent`.slice(0, 80) } });
  await prisma.organization.update({ where: { id: user.orgId }, data: { industry: ind.id, setupDone: true } });
  if (!org.setupDone) {
    await ingestText({ id: user.orgId, db: user.db }, { title: `${ind.name} FAQ (sample — replace with yours)`, category: "faq", text: ind.sampleFaq, kind: "md", userId: user.id, agentId: agent.id }).catch(() => undefined);
  }
  await audit(user.orgId, user.id, "onboarding.first_agent", "Agent", agent.id, { industry: ind.id });
  redirect("/app?welcome=1");
}
