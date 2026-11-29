"use client";

import { Area, AreaChart, CartesianGrid, Legend, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";

export type ActivityPoint = { label: string; inbound: number; outbound: number; answered: number };

const tooltip = {
  contentStyle: { background: "var(--color-popover)", border: "1px solid var(--chart-grid)", borderRadius: 8, color: "var(--color-ink)", fontSize: 12 },
  labelStyle: { color: "var(--color-muted)", marginBottom: 4 },
  itemStyle: { color: "var(--color-ink)", padding: 0 },
  cursor: { stroke: "var(--chart-bar-muted)", strokeWidth: 1 },
};

/** Calls activity: inbound (sky) and outbound (lime) stacked, answered as a line. Real data only. */
export function CallsActivityChart({ data }: { data: ActivityPoint[] }) {
  return (
    <div className="h-[280px] w-full" role="img" aria-label="Calls activity: inbound and outbound calls over time">
      <ResponsiveContainer width="100%" height="100%">
        <AreaChart data={data} margin={{ top: 8, right: 8, bottom: 0, left: -18 }}>
          <defs>
            <linearGradient id="gIn" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="var(--chart-sky)" stopOpacity={0.35} />
              <stop offset="100%" stopColor="var(--chart-sky)" stopOpacity={0.02} />
            </linearGradient>
            <linearGradient id="gOut" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="var(--chart-lime)" stopOpacity={0.35} />
              <stop offset="100%" stopColor="var(--chart-lime)" stopOpacity={0.02} />
            </linearGradient>
          </defs>
          <CartesianGrid vertical={false} stroke="var(--chart-grid)" strokeDasharray="3 3" />
          <XAxis dataKey="label" tick={{ fill: "var(--color-muted)", fontSize: 12 }} tickLine={false} axisLine={{ stroke: "var(--chart-grid)" }} minTickGap={16} />
          <YAxis allowDecimals={false} tick={{ fill: "var(--color-muted)", fontSize: 12 }} tickLine={false} axisLine={false} />
          <Tooltip {...tooltip} />
          <Legend iconType="circle" iconSize={8} wrapperStyle={{ fontSize: 12, color: "var(--color-muted)", paddingTop: 8 }} />
          <Area type="monotone" dataKey="inbound" name="Inbound" stackId="calls" stroke="var(--chart-sky)" strokeWidth={2} fill="url(#gIn)" />
          <Area type="monotone" dataKey="outbound" name="Outbound" stackId="calls" stroke="var(--chart-lime)" strokeWidth={2} fill="url(#gOut)" />
          <Area type="monotone" dataKey="answered" name="Answered" stroke="var(--color-ink)" strokeWidth={1.5} strokeDasharray="4 4" fill="none" />
        </AreaChart>
      </ResponsiveContainer>
    </div>
  );
}
