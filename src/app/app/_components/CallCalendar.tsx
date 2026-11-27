import Link from "next/link";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { cn } from "@/lib/util";

export type DayCount = { total: number; answered: number };

const WEEKDAYS = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];

/**
 * Monthly calendar grid showing call counts per day. Clicking a date selects it on the dashboard
 * so teams can inspect any day's call history without leaving the overview.
 */
export function CallCalendar({
  year,
  month,
  monthLabel,
  daysInMonth,
  firstWeekday,
  selectedDate,
  todayKey,
  counts,
}: {
  year: number;
  month: number;
  monthLabel: string;
  daysInMonth: number;
  firstWeekday: number;
  selectedDate: string;
  todayKey: string;
  counts: Record<string, DayCount>;
}) {
  const pad = (n: number) => String(n).padStart(2, "0");
  const currentMonth = `${year}-${pad(month)}`;
  const prevMonth = month === 1 ? `${year - 1}-12` : `${year}-${pad(month - 1)}`;
  const nextMonth = month === 12 ? `${year + 1}-01` : `${year}-${pad(month + 1)}`;

  const cells: (number | null)[] = [
    ...Array.from({ length: firstWeekday }, () => null),
    ...Array.from({ length: daysInMonth }, (_, i) => i + 1),
  ];

  return (
    <div>
      <div className="mb-3 flex items-center justify-between gap-2">
        <p className="text-sm font-extrabold tracking-tight text-ink">{monthLabel}</p>
        <div className="flex items-center gap-1">
          <Link
            href={`/app?month=${prevMonth}&date=${prevMonth}-01`}
            aria-label="Previous month"
            className="grid h-8 w-8 place-items-center rounded-xl bg-white/80 text-ink-2 ring-1 ring-blue-100 transition-colors hover:bg-blue-50"
          >
            <ChevronLeft size={16} />
          </Link>
          <Link
            href={`/app?month=${todayKey.slice(0, 7)}&date=${todayKey}`}
            className="rounded-xl bg-white/80 px-2.5 py-1 text-xs font-bold text-primary ring-1 ring-blue-100 transition-colors hover:bg-blue-50"
          >
            Today
          </Link>
          <Link
            href={`/app?month=${nextMonth}&date=${nextMonth}-01`}
            aria-label="Next month"
            className="grid h-8 w-8 place-items-center rounded-xl bg-white/80 text-ink-2 ring-1 ring-blue-100 transition-colors hover:bg-blue-50"
          >
            <ChevronRight size={16} />
          </Link>
        </div>
      </div>

      <div className="grid grid-cols-7 gap-1 text-center text-[0.68rem] font-bold uppercase tracking-wider text-muted">
        {WEEKDAYS.map((w) => (
          <div key={w} className="py-1">{w}</div>
        ))}
      </div>

      <div className="mt-1 grid grid-cols-7 gap-1.5">
        {cells.map((day, idx) => {
          if (day === null) return <div key={`empty-${idx}`} className="h-14 rounded-xl" />;
          const key = `${currentMonth}-${pad(day)}`;
          const stat = counts[key];
          const isSelected = key === selectedDate;
          const isToday = key === todayKey;
          return (
            <Link
              key={key}
              href={`/app?month=${currentMonth}&date=${key}`}
              className={cn(
                "group relative flex h-14 flex-col items-center justify-between rounded-xl p-1.5 text-xs transition-all",
                isSelected
                  ? "bg-gradient-to-br from-blue-600 to-sky-500 text-white shadow-md ring-2 ring-blue-300"
                  : stat?.total
                    ? "bg-white/90 text-ink ring-1 ring-blue-200/80 hover:bg-blue-50/90"
                    : "bg-white/45 text-muted ring-1 ring-blue-100/60 hover:bg-white/80",
              )}
            >
              <span className={cn("self-start text-[0.72rem] font-bold leading-none", isToday && !isSelected && "text-primary underline")}>
                {day}
              </span>
              {stat?.total ? (
                <span
                  className={cn(
                    "digits rounded-full px-1.5 py-0.5 text-[0.65rem] font-extrabold leading-none",
                    isSelected ? "bg-white/25 text-white" : "bg-blue-100 text-blue-800",
                  )}
                >
                  {stat.total}
                </span>
              ) : (
                <span className="h-3" />
              )}
            </Link>
          );
        })}
      </div>
    </div>
  );
}
