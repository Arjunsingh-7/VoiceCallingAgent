import type { Metadata } from "next";
import Link from "@/components/PortalLink";
import { ArrowUpRight, Hash, Phone, PhoneForwarded, PlugZap, RefreshCw, Trash2 } from "lucide-react";
import { listAgents, splitList } from "@/lib/agents";
import { requireUser } from "@/lib/auth/guard";
import { isPlatformAdmin } from "@/lib/auth/platform";
import { industryOf } from "@/lib/industries";
import { formatPhone } from "@/lib/phone";
import { MANAGERS } from "@/lib/roles";
import { getSettings } from "@/lib/settings";
import { CARRIER_NAME, PROVIDER_NAME, type NumberProvider, type SipCarrier } from "@/lib/telephony/numbers-core";
import { carrierKeys, listPhoneNumbers } from "@/lib/telephony/vapi-numbers";
import { ActionForm } from "../_components/ActionForm";
import { Badge, Card, CardHeader, Empty, PageTitle } from "../_components/ui";
import { AddNumberForm } from "./AddNumberForm";
import { assignNumber, removeNumber, retryNumber } from "./actions";

export const metadata: Metadata = { title: "Phone numbers" };

/** Every phone number in the workspace: which agent answers it, whether it is live, and how busy it is. */
export default async function NumbersPage() {
  const user = await requireUser();
  const db = user.db;
  const canManage = MANAGERS.includes(user.role);
  // White-label: carriers, provider ids and number setup are only shown to the platform team.
  const platform = await isPlatformAdmin(user);
  const agents = await listAgents(user, { includeInactive: true });
  const [rows, settings] = await Promise.all([listPhoneNumbers(user), getSettings(user.orgId)]);
  const ck = carrierKeys(settings);
  const agentName = (id: number | null) => agents.find((a) => a.id === id)?.name ?? "—";
  const connectedAgents = agents.filter((a) => a.active).map((a) => ({ id: a.id, name: a.name, connected: Boolean(a.vapiAssistantId) }));

  const numbers = agents.flatMap((a) => splitList(a.twilioPhoneNumbers).map((n) => ({ number: n, agent: a })));
  const vapiIds = agents.flatMap((a) => splitList(a.vapiPhoneNumbers).map((id) => ({ id, agent: a })));
  const transfers = agents.filter((a) => a.transferNumber).map((a) => ({ number: a.transferNumber!, agent: a }));

  const list = numbers.map((n) => n.number);
  const [inbound, outbound] = list.length
    ? await Promise.all([
        db.call.groupBy({ by: ["toNumber"], where: { isTest: false, direction: "INBOUND", toNumber: { in: list } }, _count: true }),
        db.call.groupBy({ by: ["fromNumber"], where: { isTest: false, direction: "OUTBOUND", fromNumber: { in: list } }, _count: true }),
      ])
    : [[], []];
  const inCount = (n: string) => inbound.find((r) => r.toNumber === n)?._count ?? 0;
  const outCount = (n: string) => outbound.find((r) => r.fromNumber === n)?._count ?? 0;

  return (
    <>
      <PageTitle eyebrow="Agents" title="Phone numbers" sub="Each number belongs to one agent: calls to it are answered by that agent, and that agent calls out from it." />

      {!platform && (
        <Card className="mb-5">
          <CardHeader title="Your phone numbers" sub="Set up and maintained by our team — no carrier account or keys needed" icon={Phone} />
          <p className="text-sm text-ink-2">
            Choose which agent answers each number below. Need another number (local, toll-free or another city)? Contact support and we will add it to your workspace.
          </p>
        </Card>
      )}

      {canManage && platform && (
        <Card className="mb-5">
          <CardHeader title="Add a phone number" sub="Twilio, Vonage, Telnyx, any SIP trunk (Plivo, Exotel, Tata Smartflo) or a free Vapi test number — connected through your Vapi account" icon={PlugZap} />
          <AddNumberForm agents={connectedAgents} keys={{ vonage: Boolean(ck.vonageApiKey && ck.vonageApiSecret), telnyx: Boolean(ck.telnyxApiKey) }} />
        </Card>
      )}

      {rows.length > 0 && (
        <Card flush className="mb-5 overflow-hidden">
          <div className="p-5 pb-0 sm:p-6 sm:pb-0"><CardHeader title={platform ? "Connected carriers" : "Assigned numbers"} sub={`${rows.length} number${rows.length === 1 ? "" : "s"}`} icon={PlugZap} /></div>
          <div className="overflow-x-auto">
            <table className="table">
              <thead><tr><th>Number</th>{platform && <th>Carrier</th>}<th>Agent</th><th>Status</th>{canManage && platform && <th />}</tr></thead>
              <tbody>
                {rows.map((r) => (
                  <tr key={r.id}>
                    <td className="whitespace-nowrap">
                      <span className="font-semibold text-ink">{r.number ? formatPhone(r.number) : "Assigning…"}</span>
                      {r.label && <span className="block text-xs text-muted">{r.label}</span>}
                    </td>
                    {platform && (
                      <td className="whitespace-nowrap text-sm">
                        {PROVIDER_NAME[r.provider as NumberProvider] ?? r.provider}
                        {r.carrier && <span className="block text-xs text-muted">{CARRIER_NAME[r.carrier as SipCarrier] ?? r.carrier}</span>}
                        {r.provider === "vapi" && <span className="block text-xs text-muted">inbound only</span>}
                      </td>
                    )}
                    <td>
                      {canManage && connectedAgents.some((a) => a.connected) ? (
                        <ActionForm action={assignNumber} inline submit="Move" pendingText="…" variant="btn-ghost">
                          <input type="hidden" name="id" value={r.id} />
                          <select name="agentId" defaultValue={r.agentId ?? undefined} className="input py-1 text-sm" aria-label="Agent">
                            {connectedAgents.filter((a) => a.connected).map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}
                          </select>
                        </ActionForm>
                      ) : <span className="text-sm">{agentName(r.agentId)}</span>}
                    </td>
                    <td className="max-w-[18rem]">
                      {r.status === "active" ? <Badge tone="green" dot>live</Badge> : r.status === "error" ? <Badge tone="red" dot>error</Badge> : <Badge tone="amber" dot>pending</Badge>}
                      {platform ? (
                        r.lastError && <span className="mt-1 block break-words text-xs text-rose-700">{r.lastError}</span>
                      ) : (
                        r.status !== "active" && <span className="mt-1 block text-xs text-muted">Our team is setting this number up.</span>
                      )}
                      {!platform && r.provider === "vapi" && <span className="mt-1 block text-xs text-muted">Answers incoming calls only</span>}
                    </td>
                    {canManage && platform && (
                      <td className="text-right">
                        <div className="inline-flex flex-wrap justify-end gap-2">
                          {r.status !== "active" && (
                            <ActionForm action={retryNumber} inline submit="Retry" pendingText="Connecting…" icon={<RefreshCw size={14} />} variant="btn-ghost">
                              <input type="hidden" name="id" value={r.id} />
                            </ActionForm>
                          )}
                          <ActionForm action={removeNumber} inline submit="Remove" pendingText="Removing…" icon={<Trash2 size={14} />} variant="btn-danger">
                            <input type="hidden" name="id" value={r.id} />
                          </ActionForm>
                        </div>
                      </td>
                    )}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Card>
      )}

      <Card flush className="overflow-hidden">
        <div className="p-5 pb-0 sm:p-6 sm:pb-0"><CardHeader title={platform ? "Agent Twilio numbers" : "Numbers on agents"} sub={numbers.length ? `${numbers.length} number${numbers.length === 1 ? "" : "s"} on ${new Set(numbers.map((n) => n.agent.id)).size} agent(s)` : "No numbers yet"} icon={Phone} /></div>
        {numbers.length ? (
          <div className="overflow-x-auto">
            <table className="table">
              <thead><tr><th>Number</th><th>Agent</th><th>Status</th><th className="text-right">Inbound calls</th><th className="text-right">Outbound calls</th>{canManage && <th />}</tr></thead>
              <tbody>
                {numbers.map(({ number, agent }) => {
                  const live = agent.active && Boolean(agent.vapiAssistantId) && splitList(agent.vapiPhoneNumbers).length > 0;
                  return (
                    <tr key={number}>
                      <td className="whitespace-nowrap font-semibold text-ink">{formatPhone(number)}</td>
                      <td>
                        <Link href={`/app/agents/${agent.id}`} className="font-medium text-ink-2 hover:text-primary">{agent.name}</Link>
                        <span className="block text-xs text-muted">{industryOf(agent.industry).name} · {agent.agentName}{agent.isDefault ? " · default" : ""}</span>
                      </td>
                      <td>{!agent.active ? <Badge>paused</Badge> : live ? <Badge tone="green" dot>live</Badge> : <Badge tone="amber" dot>{platform ? "not connected" : "not activated"}</Badge>}</td>
                      <td className="text-right tabular-nums">{inCount(number)}</td>
                      <td className="text-right tabular-nums">{outCount(number)}</td>
                      {canManage && <td className="text-right"><Link href={`/app/agents/${agent.id}`} className="btn btn-ghost btn-sm">Edit on agent <ArrowUpRight size={14} /></Link></td>}
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        ) : (
          <div className="p-5 sm:p-6">
            <Empty>
              {platform
                ? <>No phone numbers yet. Buy a voice number in Twilio, add it on an agent&apos;s page under “Phone numbers for this agent”, then press Connect / update Vapi.</>
                : <>No number on an agent yet. Your numbers are added by our team — contact support to get one.</>}
              {canManage && <><br /><Link href="/app/agents" className="mt-3 inline-block font-semibold text-primary">Go to AI agents →</Link></>}
            </Empty>
          </div>
        )}
      </Card>

      <div className="mt-5 grid grid-cols-1 gap-5 xl:grid-cols-2">
        {platform && <Card>
          <CardHeader title="Vapi phone number ids" sub="Created by Connect (or pasted on an agent)" icon={Hash} />
          {vapiIds.length ? (
            <ul className="divide-y divide-line text-sm">
              {vapiIds.map(({ id, agent }) => (
                <li key={id} className="flex flex-wrap items-center justify-between gap-2 py-2.5">
                  <span className="min-w-0 break-all font-mono text-xs text-ink-2">{id}</span>
                  <Link href={`/app/agents/${agent.id}`} className="text-xs font-semibold text-primary">{agent.name}</Link>
                </li>
              ))}
            </ul>
          ) : <Empty>None yet: press Connect / update Vapi after adding a Twilio number to an agent.</Empty>}
        </Card>}
        <Card>
          <CardHeader title="Hand-over numbers" sub="Where agents transfer a caller to a person" icon={PhoneForwarded} />
          {transfers.length ? (
            <ul className="divide-y divide-line text-sm">
              {transfers.map(({ number, agent }) => (
                <li key={`${agent.id}-${number}`} className="flex flex-wrap items-center justify-between gap-2 py-2.5">
                  <span className="font-semibold text-ink">{formatPhone(number)}</span>
                  <Link href={`/app/agents/${agent.id}`} className="text-xs font-semibold text-primary">{agent.name}</Link>
                </li>
              ))}
            </ul>
          ) : <Empty>No hand-over numbers. Callers who ask for a person get a callback task instead.</Empty>}
        </Card>
      </div>
    </>
  );
}
