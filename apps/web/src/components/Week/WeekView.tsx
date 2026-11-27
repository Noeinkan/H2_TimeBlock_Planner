import { Moon, TriangleAlert } from "lucide-react";
import type { WeekDay } from "../../types";
import { CATEGORY_STYLES } from "../../lib/categoryStyles";
import { formatTimeLondon } from "../../lib/tz";
import { LoadError } from "../LoadingStates";
import { layoutBlocks } from "../ScheduleGrid/overlap";

interface WeekViewProps {
  days: WeekDay[] | null;
  error: string | null;
  onRetry: () => void;
  today: string;
  /** Open the day view on this date. */
  onOpenDay: (date: string) => void;
}

const weekdayShort = (date: string) =>
  new Date(`${date}T12:00:00Z`).toLocaleDateString("en-GB", { timeZone: "UTC", weekday: "short" });
const dayOfMonth = (date: string) => Number(date.slice(8, 10));

export function WeekView({ days, error, onRetry, today, onOpenDay }: WeekViewProps) {
  if (!days && error) return <LoadError message={error} onRetry={onRetry} />;

  const planned = days?.reduce((s, d) => s + d.deep_planned_hours, 0) ?? 0;
  const done = days?.reduce((s, d) => s + d.deep_done_hours, 0) ?? 0;
  const shutdowns = days?.filter((d) => d.shutdown_done).length ?? 0;

  return (
    <section
      className="card flex h-full min-h-0 flex-col overflow-hidden print:h-auto print:overflow-visible"
      aria-label="Week overview"
    >
      <header className="flex flex-wrap items-center justify-between gap-2 border-b border-zinc-100 px-4 py-3">
        <div>
          <h2 className="section-title text-sm">Week</h2>
          <p className="text-xs text-zinc-500 tabular" aria-live="polite">
            {days ? (
              <>
                Deep work {done.toFixed(1)} / {planned.toFixed(1)} h · {shutdowns} of 7 days shut down
              </>
            ) : (
              "Loading…"
            )}
          </p>
        </div>
        <p className="hidden text-xs text-zinc-400 md:block print:hidden">Click a day to plan it</p>
      </header>

      <div className="scroll-thin grid min-h-0 flex-1 grid-cols-1 divide-y divide-zinc-100 overflow-y-auto md:grid-cols-7 md:divide-x md:divide-y-0 md:overflow-hidden print:grid-cols-7 print:divide-x print:divide-y-0 print:overflow-visible">
        {(days ?? Array.from({ length: 7 }, () => null)).map((day, i) => {
          if (!day) {
            return (
              <div key={i} className="space-y-2 p-3" aria-hidden>
                <div className="h-9 w-10 animate-pulse rounded bg-zinc-100" />
                <div className="h-12 animate-pulse rounded bg-zinc-100" />
                <div className="h-8 animate-pulse rounded bg-zinc-100" />
              </div>
            );
          }
          const isToday = day.date === today;
          const pct = day.deep_planned_hours
            ? Math.min(100, (day.deep_done_hours / day.deep_planned_hours) * 100)
            : 0;
          return (
            <div key={day.date} className={`flex min-h-0 flex-col ${day.date < today ? "bg-zinc-50/50" : ""}`}>
              <button
                type="button"
                onClick={() => onOpenDay(day.date)}
                className="group border-b border-zinc-100 px-3 py-2.5 text-left transition hover:bg-zinc-50"
                aria-label={`Open ${weekdayShort(day.date)} ${dayOfMonth(day.date)}${isToday ? ", today" : ""}`}
              >
                <div className="flex items-center justify-between">
                  <span
                    className={`text-[11px] font-semibold uppercase tracking-wide ${isToday ? "text-indigo-600" : "text-zinc-500"}`}
                  >
                    {weekdayShort(day.date)}
                  </span>
                  {day.shutdown_done && (
                    <Moon className="h-3.5 w-3.5 text-violet-500" aria-label="Shut down" role="img" />
                  )}
                </div>
                <span
                  className={`mt-0.5 inline-flex h-8 min-w-8 items-center justify-center rounded-full text-lg font-semibold tabular ${
                    isToday ? "bg-indigo-600 px-2 text-white" : "text-zinc-900"
                  }`}
                >
                  {dayOfMonth(day.date)}
                </span>
                <div className="mt-2 h-1 overflow-hidden rounded-full bg-zinc-100">
                  <div className="h-full rounded-full bg-indigo-500" style={{ width: `${pct}%` }} />
                </div>
                <p className="mt-1 text-[11px] text-zinc-500 tabular">
                  {day.deep_planned_hours ? `${day.deep_done_hours.toFixed(1)}/${day.deep_planned_hours.toFixed(1)}h deep` : "No deep work"}
                </p>
              </button>
              <ul className="scroll-thin min-h-0 flex-1 space-y-1 overflow-y-auto p-1.5 print:overflow-visible">
                {day.blocks.length === 0 && (
                  <li className="px-2 py-4 text-center text-xs text-zinc-400">Nothing planned</li>
                )}
                {layoutBlocks(day.blocks, day.date).map(({ block: b, lanes }) => {
                  const style = CATEGORY_STYLES[b.category];
                  const faded = b.status === "done" || b.status === "skipped";
                  return (
                    <li key={b.id}>
                      <button
                        type="button"
                        onClick={() => onOpenDay(day.date)}
                        className={`relative w-full overflow-hidden rounded-md border py-1 pl-2.5 pr-1.5 text-left ${style.card} ${faded ? "opacity-60" : ""}`}
                      >
                        <span aria-hidden className={`absolute inset-y-0 left-0 w-[3px] ${style.accent}`} />
                        <span className={`flex flex-wrap items-center gap-x-1 text-[11px] tabular ${style.subtext}`}>
                          {lanes > 1 && (
                            <TriangleAlert className="h-3 w-3 shrink-0 text-amber-700" role="img" aria-label="Schedule conflict" />
                          )}
                          {formatTimeLondon(b.start_utc)}–{formatTimeLondon(b.end_utc)}
                        </span>
                        <span
                          className={`block truncate text-xs font-medium ${style.text} ${b.status === "skipped" ? "line-through" : ""}`}
                        >
                          {b.title || "Untitled"}
                        </span>
                      </button>
                    </li>
                  );
                })}
              </ul>
            </div>
          );
        })}
      </div>
    </section>
  );
}
