import { londonDateStr, addDays } from "../lib/tz";

interface DateHeaderProps {
  date: string;
  onDateChange: (date: string) => void;
}

export function DateHeader({ date, onDateChange }: DateHeaderProps) {
  const today = londonDateStr();
  const tomorrow = addDays(today, 1);

  return (
    <div className="flex flex-wrap items-center gap-2">
      <h1 className="font-serif text-xl md:text-2xl font-bold tracking-tight">
        Time Block Planner
      </h1>
      <div className="flex rounded-lg border border-stone-300 overflow-hidden text-sm">
        <button
          type="button"
          className={`min-h-10 px-3 py-2 ${date === today ? "bg-stone-800 text-white" : "bg-white hover:bg-stone-50"}`}
          onClick={() => onDateChange(today)}
        >
          Today
        </button>
        <button
          type="button"
          className={`min-h-10 px-3 py-2 border-l ${date === tomorrow ? "bg-stone-800 text-white" : "bg-white hover:bg-stone-50"}`}
          onClick={() => onDateChange(tomorrow)}
        >
          Tomorrow
        </button>
      </div>
      <input
        type="date"
        value={date}
        onChange={(e) => onDateChange(e.target.value)}
        className="border border-stone-300 rounded px-2 py-2 text-sm min-h-10"
        aria-label="Pick date"
      />
    </div>
  );
}
