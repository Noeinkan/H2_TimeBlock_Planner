import type { StatsResponse } from "../types";

interface MetricsBarProps {
  stats: StatsResponse | null;
  date: string;
}

export function MetricsBar({ stats, date }: MetricsBarProps) {
  const today = stats?.by_day.find((d) => d.date === date);
  const planned = today?.planned ?? 0;
  const done = today?.done ?? 0;
  const streak = stats?.streak ?? 0;

  return (
    <div className="flex flex-wrap gap-3 text-sm text-stone-600" data-testid="metrics-bar">
      <span>
        Deep: <strong>{done.toFixed(1)}</strong> / {planned.toFixed(1)} h
      </span>
      <span>
        Streak: <strong>{streak}</strong> days
      </span>
    </div>
  );
}
