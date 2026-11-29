"use client";

import { Bar, BarChart, CartesianGrid, Cell, Legend, Pie, PieChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";

export type ActivityPoint = { label: string; extracted: number; verified: number; needs_clarification: number; failed: number };
export type Slice = { name: string; value: number; color: string };

const axis = { fontSize: 12, fill: "var(--color-muted)" };
/** Legend labels in muted text (series colours stay on the dots). */
const legendText = (value: string) => <span style={{ color: "var(--color-muted)" }}>{value}</span>;
const tooltip = {
  contentStyle: { background: "var(--color-popover)", border: "1px solid var(--chart-grid)", borderRadius: 10, boxShadow: "var(--lift-shadow)", fontSize: 13, color: "var(--color-ink)" },
  labelStyle: { color: "var(--color-muted)", marginBottom: 4 },
  itemStyle: { color: "var(--color-ink)", padding: 0 },
};

/** Answers extracted per day, stacked by status. */
export function ExtractionActivity({ data }: { data: ActivityPoint[] }) {
  const every = data.length > 31 ? 13 : data.length > 10 ? 4 : 0;
  return (
    <div className="h-72 w-full" role="img" aria-label="Answers extracted per day by status">
      <ResponsiveContainer width="100%" height="100%">
        <BarChart data={data} margin={{ top: 8, right: 8, left: -18, bottom: 0 }}>
          <CartesianGrid vertical={false} stroke="var(--chart-grid)" />
          <XAxis dataKey="label" tick={axis} tickLine={false} axisLine={false} interval={every} />
          <YAxis allowDecimals={false} tick={axis} tickLine={false} axisLine={false} />
          <Tooltip cursor={{ fill: "var(--chart-cursor)" }} {...tooltip} />
          <Legend iconType="circle" wrapperStyle={{ fontSize: 12 }} formatter={legendText} />
          <Bar dataKey="verified" name="Verified" stackId="a" fill="var(--chart-green)" />
          <Bar dataKey="extracted" name="Extracted" stackId="a" fill="var(--chart-lime)" />
          <Bar dataKey="needs_clarification" name="Needs clarification" stackId="a" fill="var(--chart-amber)" />
          <Bar dataKey="failed" name="Failed" stackId="a" fill="var(--chart-red)" radius={[4, 4, 0, 0]} />
        </BarChart>
      </ResponsiveContainer>
    </div>
  );
}

/** Lead status donut with a legend. */
export function LeadDonut({ data }: { data: Slice[] }) {
  const total = data.reduce((n, d) => n + d.value, 0);
  return (
    <div className="grid grid-cols-1 items-center gap-4 sm:grid-cols-[180px_minmax(0,1fr)]">
      <div className="relative mx-auto h-44 w-44" role="img" aria-label="Leads by status">
        <ResponsiveContainer width="100%" height="100%">
          <PieChart>
            <Pie data={data} dataKey="value" nameKey="name" innerRadius="62%" outerRadius="100%" paddingAngle={data.length > 1 ? 2 : 0} stroke="none">
              {data.map((d) => <Cell key={d.name} fill={d.color} />)}
            </Pie>
            <Tooltip {...tooltip} />
          </PieChart>
        </ResponsiveContainer>
        <div className="pointer-events-none absolute inset-0 grid place-items-center text-center">
          <div>
            <p className="digits text-2xl">{total}</p>
            <p className="text-xs text-muted">leads</p>
          </div>
        </div>
      </div>
      <ul className="space-y-2 text-sm">
        {data.map((d) => (
          <li key={d.name} className="flex items-center justify-between gap-3">
            <span className="flex items-center gap-2"><span className="h-2.5 w-2.5 rounded-full" style={{ background: d.color }} /> {d.name}</span>
            <span className="font-semibold text-ink">{d.value} <span className="text-xs font-normal text-muted">{total ? Math.round((d.value / total) * 100) : 0}%</span></span>
          </li>
        ))}
      </ul>
    </div>
  );
}
