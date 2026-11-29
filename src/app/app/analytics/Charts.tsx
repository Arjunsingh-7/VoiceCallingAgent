"use client";

import { Bar, BarChart, CartesianGrid, Cell, Legend, Pie, PieChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";

export type DayPoint = { label: string; inbound: number; outbound: number };
export type Slice = { name: string; value: number; color: string };
export type AgentPoint = { name: string; calls: number; answered: number };

const axis = { fontSize: 12, fill: "var(--color-muted)" };
/** Legend labels in muted text (series colours stay on the dots). */
const legendText = (value: string) => <span style={{ color: "var(--color-muted)" }}>{value}</span>;
const tooltip = {
  contentStyle: { background: "var(--color-popover)", border: "1px solid var(--chart-grid)", borderRadius: 10, boxShadow: "var(--lift-shadow)", fontSize: 13, color: "var(--color-ink)" },
  labelStyle: { color: "var(--color-muted)", marginBottom: 4 },
  itemStyle: { color: "var(--color-ink)", padding: 0 },
};

/** Calls per day, inbound (emerald) stacked with outbound (blue). */
export function CallsPerDay({ data }: { data: DayPoint[] }) {
  const every = data.length > 31 ? 13 : data.length > 10 ? 4 : 0;
  return (
    <div className="h-72 w-full">
      <ResponsiveContainer width="100%" height="100%">
        <BarChart data={data} margin={{ top: 8, right: 8, left: -18, bottom: 0 }}>
          <CartesianGrid vertical={false} stroke="var(--chart-grid)" />
          <XAxis dataKey="label" tick={axis} tickLine={false} axisLine={false} interval={every} />
          <YAxis allowDecimals={false} tick={axis} tickLine={false} axisLine={false} />
          <Tooltip cursor={{ fill: "var(--chart-cursor)" }} {...tooltip} />
          <Legend iconType="circle" wrapperStyle={{ fontSize: 12 }} formatter={legendText} />
          <Bar dataKey="inbound" name="Inbound" stackId="a" fill="var(--chart-sky)" />
          <Bar dataKey="outbound" name="Outbound" stackId="a" fill="var(--chart-lime)" radius={[4, 4, 0, 0]} />
        </BarChart>
      </ResponsiveContainer>
    </div>
  );
}

/** Call results as a donut, in the call-state colours. */
export function OutcomeDonut({ data }: { data: Slice[] }) {
  const total = data.reduce((n, d) => n + d.value, 0);
  return (
    <div className="grid grid-cols-1 items-center gap-4 sm:grid-cols-[180px_minmax(0,1fr)]">
      <div className="relative mx-auto h-44 w-44">
        <ResponsiveContainer width="100%" height="100%">
          <PieChart>
            <Pie data={data} dataKey="value" nameKey="name" innerRadius="62%" outerRadius="100%" paddingAngle={data.length > 1 ? 2 : 0} stroke="none">
              {data.map((d) => <Cell key={d.name} fill={d.color} />)}
            </Pie>
            <Tooltip {...tooltip} />
          </PieChart>
        </ResponsiveContainer>
        <div className="pointer-events-none absolute inset-0 grid place-items-center text-center">
          <div><p className="digits text-2xl">{total}</p><p className="text-xs text-muted">finished</p></div>
        </div>
      </div>
      <ul className="space-y-2 text-sm">
        {data.map((d) => (
          <li key={d.name} className="flex items-center gap-2.5">
            <span className="h-2.5 w-2.5 shrink-0 rounded-full" style={{ background: d.color }} />
            <span className="min-w-0 flex-1 truncate text-ink-2">{d.name}</span>
            <span className="font-semibold tabular-nums text-ink">{d.value}</span>
            <span className="w-10 text-right text-xs tabular-nums text-muted">{total ? Math.round((d.value / total) * 100) : 0}%</span>
          </li>
        ))}
      </ul>
    </div>
  );
}

/** Calls and answered calls per agent. */
export function ByAgent({ data }: { data: AgentPoint[] }) {
  return (
    <div className="w-full" style={{ height: Math.max(160, data.length * 52 + 40) }}>
      <ResponsiveContainer width="100%" height="100%">
        <BarChart data={data} layout="vertical" margin={{ top: 4, right: 12, left: 0, bottom: 0 }}>
          <CartesianGrid horizontal={false} stroke="var(--chart-grid)" />
          <XAxis type="number" allowDecimals={false} tick={axis} tickLine={false} axisLine={false} />
          <YAxis type="category" dataKey="name" width={110} tick={axis} tickLine={false} axisLine={false} />
          <Tooltip cursor={{ fill: "var(--chart-cursor)" }} {...tooltip} />
          <Legend iconType="circle" wrapperStyle={{ fontSize: 12 }} formatter={legendText} />
          <Bar dataKey="calls" name="Calls" fill="var(--chart-bar-muted)" radius={[0, 4, 4, 0]} />
          <Bar dataKey="answered" name="Answered" fill="var(--chart-lime)" radius={[0, 4, 4, 0]} />
        </BarChart>
      </ResponsiveContainer>
    </div>
  );
}
