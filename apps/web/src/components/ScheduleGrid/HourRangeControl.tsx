interface HourRangeControlProps {
  startHour: number;
  endHour: number;
  error: string | null;
  onStartChange: (hour: number) => void;
  onEndChange: (hour: number) => void;
}

const pad = (h: number) => `${String(h).padStart(2, "0")}:00`;
const HOURS = Array.from({ length: 25 }, (_, h) => h);

/** Two compact selects for the first and last hour shown on the grid. */
export function HourRangeControl({
  startHour,
  endHour,
  error,
  onStartChange,
  onEndChange,
}: HourRangeControlProps) {
  const selectClass =
    "h-8 rounded-md border border-zinc-200 bg-white pl-2 pr-7 text-[13px] tabular text-zinc-700 shadow-sm hover:border-zinc-300 focus:border-indigo-500 focus:outline-none focus:ring-4 focus:ring-indigo-500/15";
  return (
    <div className="flex items-center gap-1.5 text-[13px] text-zinc-500">
      <label className="sr-only" htmlFor="grid-start-hour">
        First hour shown
      </label>
      <select
        id="grid-start-hour"
        className={selectClass}
        value={startHour}
        onChange={(e) => onStartChange(Number(e.target.value))}
        aria-invalid={error != null}
        aria-describedby={error ? "hour-error" : undefined}
      >
        {HOURS.slice(0, 24).map((h) => (
          <option key={h} value={h} disabled={h >= endHour}>
            {pad(h)}
          </option>
        ))}
      </select>
      <span aria-hidden>–</span>
      <label className="sr-only" htmlFor="grid-end-hour">
        Last hour shown
      </label>
      <select
        id="grid-end-hour"
        className={selectClass}
        value={endHour}
        onChange={(e) => onEndChange(Number(e.target.value))}
        aria-invalid={error != null}
        aria-describedby={error ? "hour-error" : undefined}
      >
        {HOURS.slice(1).map((h) => (
          <option key={h} value={h} disabled={h <= startHour}>
            {pad(h)}
          </option>
        ))}
      </select>
      {error && (
        <span id="hour-error" role="alert" className="text-xs text-red-600">
          {error}
        </span>
      )}
    </div>
  );
}
