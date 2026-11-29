import type { Metadata } from "next";
import Link from "@/components/PortalLink";
import { notFound } from "next/navigation";
import { ArrowLeft, PhoneCall } from "lucide-react";
import { requireUser } from "@/lib/auth/guard";
import { getConversation } from "@/lib/intel-admin/conversations";
import { MANAGERS } from "@/lib/roles";
import { getSettings } from "@/lib/settings";
import { duration, formatDateTime } from "@/lib/util";
import { PageTitle } from "../../../_components/ui";
import { LiveConversation, type ConversationData } from "./LiveConversation";

export const metadata: Metadata = { title: "Conversation" };

export default async function ConversationPage({ params }: { params: Promise<{ callId: string }> }) {
  const user = await requireUser();
  const s = await getSettings(user.orgId);
  const c = await getConversation(user.db, Number((await params).callId), { history: true });
  if (!c) notFound();
  const who = c.call.contact?.name || c.call.contact?.phone || `Call #${c.call.id}`;
  return (
    <>
      <Link href="/app/intelligence/conversations" className="mb-4 inline-flex items-center gap-1.5 text-sm font-semibold text-primary"><ArrowLeft size={15} /> Extracted data</Link>
      <PageTitle
        eyebrow={`Call #${c.call.id}`}
        title={who}
        sub={`${formatDateTime(c.call.startedAt, s.timezone)} · ${c.call.agent?.name ?? "No agent"}${c.call.durationSec ? ` · ${duration(c.call.durationSec)}` : ""}${c.call.contact?.phone && c.call.contact.name ? ` · ${c.call.contact.phone}` : ""}`}
      >
        <Link href={`/app/calls/${c.call.id}`} className="btn btn-ghost btn-sm"><PhoneCall size={14} /> Call record &amp; recording</Link>
      </PageTitle>
      <LiveConversation initial={c as unknown as ConversationData} timezone={s.timezone} canEdit={MANAGERS.includes(user.role)} />
    </>
  );
}
