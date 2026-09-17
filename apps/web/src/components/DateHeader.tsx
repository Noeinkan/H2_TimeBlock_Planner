import { useRef } from "react";
import { CalendarDays, ChevronLeft, ChevronRight } from "lucide-react";
import { addDays, londonDateStr } from "../lib/tz";
import { formatLongDate, formatShortDate, relativeDayLabel } from "../lib/dates";

interface DateHeaderProps {
  date: string;
  onDateChange: (date: string) => void;
  /** Days moved by the arrows: 1 in day view, 7 in week view. */
  step?: number;
  /** Replaces the long date as the title, e.g. a week range. */
  title?: string;
}

export function DateHeader({ date, onDateChange, step = 1, title }: DateHeaderProps) {
  const today = londonDateStr();
  const pickerRef = useRef<HTMLInputElement>(null);
  const relative = step === 1 ? relativeDayLabel(date, today) : null;
  const unit = step === 7 ? "week" : "day";

  const openPicker = () => {
    const input = pickerRef.current;
    if (!input) return;
    // showPicker is missing in older Safari; focusing still lets the
    // keyboard change the date there.
    try {
      input.showPicker();
    } catch {
      input.focus();
    }
  };

  return (
    <div className="flex min-w-0 items-center gap-1.5 sm:gap-2">
      <button
        type="button"
        className="btn btn-secondary btn-sm"
        onClick={() => onDateChange(today)}
        disabled={date === today}
      >
        Today
      </button>
      <div className="flex items-center">
        <button
          type="button"
          aria-label={`Previous ${unit}`}
          title={`Previous ${unit}`}
          className="btn btn-ghost btn-icon btn-sm"
          onClick={() => onDateChange(addDays(date, -step))}
        >
          <ChevronLeft className="h-4 w-4" aria-hidden />
        </button>
        <button
          type="button"
          aria-label={`Next ${unit}`}
          title={`Next ${unit}`}
          className="btn btn-ghost btn-icon btn-sm"
          onClick={() => onDateChange(addDays(date, step))}
        >
          <ChevronRight className="h-4 w-4" aria-hidden />
        </button>
      </div>
      <h1 className="relative min-w-0">
        <button
          type="button"
          onClick={openPicker}
          className="group flex min-w-0 items-center gap-2 rounded-lg px-1.5 py-1 text-left hover:bg-zinc-100"
          aria-label={`${title ?? formatLongDate(date, today)}. Pick a date`}
        >
          <span className="truncate text-[15px] font-semibold tracking-tight text-zinc-900 sm:text-lg">
            {title ?? (
              <>
                <span className="sm:hidden">{formatShortDate(date)}</span>
                <span className="hidden sm:inline">{formatLongDate(date, today)}</span>
              </>
            )}
          </span>
          {relative && (
            <span className="hidden rounded-full bg-indigo-50 px-2 py-0.5 text-xs font-medium text-indigo-700 sm:inline">
              {relative}
            </span>
          )}
          <CalendarDays
            className="h-4 w-4 shrink-0 text-zinc-400 opacity-0 transition group-hover:opacity-100"
            aria-hidden
          />
        </button>
        <input
          ref={pickerRef}
          type="date"
          value={date}
          onChange={(e) => e.target.value && onDateChange(e.target.value)}
          className="pointer-events-none absolute bottom-0 left-0 h-px w-px opacity-0"
          aria-label="Pick date"
          tabIndex={-1}
        />
      </h1>
    </div>
  );
}
