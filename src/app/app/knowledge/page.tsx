import type { Metadata } from "next";
import { BookOpen, FilePlus2 } from "lucide-react";
import { listAgents } from "@/lib/agents";
import { KNOWLEDGE_FORMAT_LABEL } from "@/lib/knowledge/formats";
import { requireUser } from "@/lib/auth/guard";
import { MANAGERS } from "@/lib/roles";
import { getSettings } from "@/lib/settings";
import { formatDate } from "@/lib/util";
import { Badge, Card, CardHeader, Empty, PageTitle } from "../_components/ui";
import { deleteDocument, setDocumentStatus } from "../actions";
import { KnowledgeTest } from "./KnowledgeTest";
import { KnowledgeUpload } from "./KnowledgeUpload";

export const metadata: Metadata = { title: "Knowledge" };
// Reading a long PDF on the server can take a while.
export const maxDuration = 60;

export default async function KnowledgePage({ searchParams }: { searchParams: Promise<{ agent?: string }> }) {
  const user = await requireUser();
  const db = user.db;
  const s = await getSettings(user.orgId);
  const docs = await db.knowledgeDocument.findMany({ orderBy: [{ status: "asc" }, { createdAt: "desc" }], include: { _count: { select: { chunks: true } }, uploadedBy: { select: { name: true } }, agent: { select: { name: true } } } });
  const agents = (await listAgents(user)).map((a) => ({ id: a.id, name: a.name }));
  const raw = Number((await searchParams).agent);
  const initialAgent = agents.some((a) => a.id === raw) ? raw : null;
  const canManage = MANAGERS.includes(user.role);
  return (
    <>
      <PageTitle eyebrow="Agents" title="Knowledge base" sub="Agents answer business questions only from these documents (tool: search_knowledge). A document is shared by all agents or used by one agent only. Anything not here becomes a follow-up for your team." />
      <div className="grid grid-cols-1 gap-5 xl:grid-cols-[minmax(0,1fr)_420px]">
        <Card flush className="overflow-hidden">
          <div className="p-5 pb-0 sm:p-6 sm:pb-0"><CardHeader title="Documents" sub={`${docs.filter((d) => d.status === "ACTIVE").length} active`} icon={BookOpen} /></div>
          {docs.length ? (
            <ul className="divide-y divide-line">
              {docs.map((d) => (
                <li key={d.id} className="flex flex-wrap items-center gap-3 px-5 py-3 sm:px-6">
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-sm font-bold">{d.title}</span>
                    <span className="block truncate text-xs text-muted">{d.category} · {d.pages ? `${d.pages} pages · ` : ""}{d._count.chunks} passages · {formatDate(d.createdAt, s.timezone)}{d.uploadedBy ? ` · ${d.uploadedBy.name}` : ""}{d.fileName ? ` · ${d.fileName}` : ""}</span>
                  </span>
                  <Badge tone={d.agent ? "violet" : "sky"}>{d.agent ? `only ${d.agent.name}` : "all agents"}</Badge>
                  {d.status === "ACTIVE" ? <Badge tone="green" dot>active</Badge> : <Badge>archived</Badge>}
                  {canManage && (
                    <form action={setDocumentStatus}>
                      <input type="hidden" name="id" value={d.id} />
                      <input type="hidden" name="status" value={d.status === "ACTIVE" ? "ARCHIVED" : "ACTIVE"} />
                      <button className="btn btn-ghost btn-sm">{d.status === "ACTIVE" ? "Archive" : "Restore"}</button>
                    </form>
                  )}
                  {canManage && d.status === "ARCHIVED" && (
                    <form action={deleteDocument}>
                      <input type="hidden" name="id" value={d.id} />
                      <button className="btn btn-ghost btn-sm text-rose-700">Delete</button>
                    </form>
                  )}
                </li>
              ))}
            </ul>
          ) : <div className="p-5 sm:p-6"><Empty>No documents yet. Add your FAQ, prices, policies and opening hours.</Empty></div>}
        </Card>
        <div className="space-y-5">
        <KnowledgeTest agents={agents} initialAgent={initialAgent} />
        {canManage && (
          <Card>
            <CardHeader title="Add knowledge" sub={`${KNOWLEDGE_FORMAT_LABEL}. PDFs of any length.`} icon={FilePlus2} />
            <KnowledgeUpload agents={agents} initialAgent={initialAgent} />
            <p className="mt-4 text-xs leading-relaxed text-muted">Any document works: price lists and sheets are read row by row, manuals section by section, and Hindi, English or Hinglish questions all match. Small knowledge bases are also given to the agent in full, so it can answer however the caller asks. Best results: one topic or question per heading (<code>## question</code>). See docs/FAQ-FORMAT.md.</p>
          </Card>
        )}
        </div>
      </div>
    </>
  );
}
