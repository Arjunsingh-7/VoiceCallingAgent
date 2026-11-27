"use client";

import Link from "next/link";
import { useMemo, useState } from "react";
import { ArrowRight, CalendarDays, ChevronLeft, ChevronRight, Headphones, PhoneCall } from "lucide-react";
import { cn } from "@/lib/util";
import { Avatar, Badge, Card, CardHeader, DIRECTION, Empty, OutcomeBadge } from "./ui";

export type CalendarCallItem = {
  id: number;
  dayKey: string;
  dateLabel: string;
  timeLabel: string;
  direction: "INBOUND" | "OUTBOUND" | "WEB";
  durationLabel: string;
  outcome: string | null;
  status: string;
  isTest: boolean;
  callerLabel: string;
  summary: string | null;
  hasRecording: boolean;
};

const WEEKDAYS = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];

/**
 * Interactive monthly call history calendar + instant day-level call log inspector.
 * Switching days is 100% client-side (0 ms) using the preloaded month's calls; only month navigation hits the server.
 */
export function CallCalendar({
  year,
  month,
  monthLabel,
  daysInMonth,
  firstWeekday,
  initialDate,
  todayKey,
  calls,
}: {
  year: number;
  month: number;
  monthLabel: string;
  daysInMonth: number;
  firstWeekday: number;
  initialDate: string;
  todayKey: string;
  calls: CalendarCallItem[];
}) {
  const pad = (n: number) => String(n).padStart(2, "0");
  const currentMonth = `${year}-${pad(month)}`;
  const prevMonth = month === 1 ? `${year - 1}-12` : `${year}-${pad(month - 1)}`;
  const nextMonth = month === 12 ? `${year + 1}-01` : `${year}-${pad(month + 1)}`;

  const [selectedDate, setSelectedDate] = useState(initialDate);
  const [dirFilter, setDirFilter] = useState<"ALL" | "INBOUND" | "OUTBOUND" | "WEB">("ALL");

  const { byDay, monthTotal, monthAnswered, activeDays } = useMemo(() => {
    const map: Record<string, CalendarCallItem[]> = {};
    let answered = 0;
    for (const c of calls) {
      (map[c.dayKey] ??= []).push(c);
      if (c.outcome && c.outcome !== "NO_ANSWER") answered += 1;
    }
    return {
      byDay: map,
      monthTotal: calls.length,
      monthAnswered: answered,
      activeDays: Object.keys(map).length,
    };
  }, [calls]);

  const selectedCalls = useMemo(() => {
    const list = byDay[selectedDate] ?? [];
    return dirFilter === "ALL" ? list : list.filter((c) => c.direction === dirFilter);
  }, [byDay, selectedDate, dirFilter]);

  const selectedLabel = useMemo(() => {
    const [y, m, d] = selectedDate.split("-").map(Number);
    if (!y || !m || !d) return selectedDate;
    return new Intl.DateTimeFormat("en-GB", {
      weekday: "short",
      day: "2-digit",
      month: "short",
      year: "numeric",
      timeZone: "UTC",
    }).format(new Date(Date.UTC(y, m - 1, d)));
  }, [selectedDate]);

  const cells: (number | null)[] = [
    ...Array.from({ length: firstWeekday }, () => null),
    ...Array.from({ length: daysInMonth }, (_, i) => i + 1),
  ];

  const isTodayInMonth = todayKey.startsWith(currentMonth);

  return (
    <div className="mt-5 grid gap-5 xl:grid-cols-[410px_minmax(0,1fr)]">
      <Card>
        <CardHeader title="Call history calendar" sub={`${monthTotal} calls across ${activeDays} active day${activeDays === 1 ? "" : "s"}`} icon={CalendarDays}>
          {monthTotal > 0 && (
            <Badge tone="blue">{Math.round((monthAnswered / monthTotal) * 100)}% engaged</Badge>
          )}
        </CardHeader>

        <div className="mb-3 flex items-center justify-between gap-2 rounded-2xl bg-blue-50/70 px-3 py-2 ring-1 ring-blue-100/80">
          <span className="text-sm font-extrabold tracking-tight text-ink">{monthLabel}</span>
          <div className="flex items-center gap-1">
            <Link
              href={`/app?month=${prevMonth}&date=${prevMonth}-01`}
              prefetch
              aria-label="Previous month"
              className="grid h-8 w-8 place-items-center rounded-xl bg-white text-ink-2 ring-1 ring-blue-100 transition-colors hover:bg-blue-50"
            >
              <ChevronLeft size={16} />
            </Link>
            {isTodayInMonth ? (
              <button
                type="button"
                onClick={() => setSelectedDate(todayKey)}
                className="rounded-xl bg-white px-2.5 py-1 text-xs font-bold text-primary ring-1 ring-blue-100 transition-colors hover:bg-blue-50"
              >
                Today
              </button>
            ) : (
              <Link
                href={`/app?month=${todayKey.slice(0, 7)}&date=${todayKey}`}
                prefetch
                className="rounded-xl bg-white px-2.5 py-1 text-xs font-bold text-primary ring-1 ring-blue-100 transition-colors hover:bg-blue-50"
              >
                Today
              </Link>
            )}
            <Link
              href={`/app?month=${nextMonth}&date=${nextMonth}-01`}
              prefetch
              aria-label="Next month"
              className="grid h-8 w-8 place-items-center rounded-xl bg-white text-ink-2 ring-1 ring-blue-100 transition-colors hover:bg-blue-50"
            >
              <ChevronRight size={16} />
            </Link>
          </div>
        </div>

        <div className="grid grid-cols-7 gap-1.5 text-center text-[0.68rem] font-extrabold uppercase tracking-wider text-muted">
          {WEEKDAYS.map((w) => (
            <div key={w} className="py-1">{w}</div>
          ))}
        </div>

        <div className="mt-1 grid grid-cols-7 gap-1.5">
          {cells.map((day, idx) => {
            if (day === null) return <div key={`empty-${idx}`} className="h-14 rounded-xl" />;
            const key = `${currentMonth}-${pad(day)}`;
            const count = byDay[key]?.length ?? 0;
            const isSelected = key === selectedDate;
            const isToday = key === todayKey;
            return (
              <button
                key={key}
                type="button"
                onClick={() => setSelectedDate(key)}
                aria-pressed={isSelected}
                aria-label={`${key}, ${count} call${count === 1 ? "" : "s"}`}
                className={cn(
                  "relative flex h-14 flex-col items-center justify-between rounded-xl p-1.5 text-xs transition-all cursor-pointer",
                  isSelected
                    ? "bg-gradient-to-br from-blue-600 to-sky-500 text-white shadow-md ring-2 ring-blue-300"
                    : count >= 3
                      ? "bg-blue-100/80 text-ink ring-1 ring-blue-200 hover:bg-blue-100"
                      : count > 0
                        ? "bg-white text-ink ring-1 ring-blue-200/80 hover:bg-blue-50/90"
                        : "bg-white/45 text-muted ring-1 ring-blue-100/60 hover:bg-white/80",
                )}
              >
                <span className="flex w-full items-center justify-between">
                  <span className={cn("text-[0.72rem] font-bold leading-none", isToday && !isSelected && "text-primary")}>
                    {day}
                  </span>
                  {isToday && (
                    <span className={cn("h-1.5 w-1.5 rounded-full", isSelected ? "bg-white" : "bg-primary")} title="Today" />
                  )}
                </span>
                {count > 0 ? (
                  <span
                    className={cn(
                      "digits rounded-full px-1.5 py-0.5 text-[0.65rem] font-extrabold leading-none",
                      isSelected ? "bg-white/25 text-white" : "bg-blue-600/10 text-blue-800",
                    )}
                  >
                    {count}
                  </span>
                ) : (
                  <span className="h-3" />
                )}
              </button>
            );
          })}
        </div>

        <div className="mt-4 flex flex-wrap items-center justify-between gap-2 border-t border-blue-100/70 pt-3 text-[0.7rem] font-semibold text-muted">
          <span className="flex items-center gap-1.5"><i className="h-2.5 w-2.5 rounded bg-white ring-1 ring-blue-200" /> 1–2 calls</span>
          <span className="flex items-center gap-1.5"><i className="h-2.5 w-2.5 rounded bg-blue-100 ring-1 ring-blue-200" /> 3+ calls</span>
          <span className="flex items-center gap-1.5"><i className="h-2.5 w-2.5 rounded bg-blue-600" /> Selected</span>
        </div>
      </Card>

      <Card flush className="flex flex-col">
        <div className="border-b border-blue-100/70 p-5 sm:p-6 sm:pb-4">
          <CardHeader
            title={`Calls on ${selectedLabel}`}
            sub={`${selectedCalls.length} call${selectedCalls.length === 1 ? "" : "s"} ${dirFilter !== "ALL" ? `(${DIRECTION[dirFilter].toLowerCase()})` : ""}`}
            icon={PhoneCall}
          >
            <Link href={`/app/calls?date=${selectedDate}`} className="text-sm font-bold text-primary hover:underline">
              Open in Calls <ArrowRight size={14} className="inline" />
            </Link>
          </CardHeader>
          <div className="mt-2 flex flex-wrap gap-1.5">
            {(["ALL", "INBOUND", "OUTBOUND", "WEB"] as const).map((d) => (
              <button
                key={d}
                type="button"
                onClick={() => setDirFilter(d)}
                className={cn(
                  "rounded-full px-3 py-1 text-xs font-bold ring-1 transition-colors cursor-pointer",
                  dirFilter === d ? "bg-primary text-white ring-primary" : "bg-white/80 text-ink-2 ring-blue-100 hover:bg-blue-50",
                )}
              >
                {d === "ALL" ? "All" : DIRECTION[d]}
              </button>
            ))}
          </div>
        </div>

        {selectedCalls.length ? (
          <ul className="scroll-thin max-h-[380px] divide-y divide-blue-100/70 overflow-y-auto">
            {selectedCalls.map((c) => (
              <li key={c.id}>
                <Link href={`/app/calls/${c.id}`} className="flex items-center gap-3 px-5 py-3.5 transition-colors hover:bg-white/70 sm:px-6">
                  <Avatar name={c.callerLabel} />
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-2">
                      <span className="truncate text-sm font-bold text-ink">{c.callerLabel}</span>
                      {c.isTest && <Badge>test</Badge>}
                      {c.hasRecording && (
                        <span className="inline-flex items-center gap-1 rounded-full bg-blue-50 px-2 py-0.5 text-[0.65rem] font-bold text-primary">
                          <Headphones size={11} /> Audio
                        </span>
                      )}
                    </div>
                    <p className="mt-0.5 truncate text-xs text-muted">
                      {DIRECTION[c.direction]} · {c.timeLabel} · {c.durationLabel}
                      {c.summary ? ` — ${c.summary}` : ""}
                    </p>
                  </div>
                  <OutcomeBadge outcome={c.outcome} status={c.status} />
                </Link>
              </li>
            ))}
          </ul>
        ) : (
          <div className="grid flex-1 place-items-center p-8">
            <Empty>No calls recorded on {selectedLabel}.</Empty>
          </div>
        )}
      </Card>
    </div>
  );
}
