import { Flame, Target } from "lucide-react";
import type { Block } from "../types";
import { deepHours } from "../lib/blocks";

interface MetricsBarProps {
  /** Blocks of the day on screen; null while it loads. */
  blocks: Block[] | null;
  /** Consecutive shut-down days up to today; null while unknown. */
  streak: number | null;
  /** Numbers only, for the narrow phone header. */
  compact?: boolean;
}

export function MetricsBar({ blocks, streak, compact = false }: MetricsBarProps) {
  // Computed from the blocks on screen so the numbers move as soon as a block
  // is marked done, instead of waiting for the next stats fetch.
  const { planned, done } = deepHours(blocks ?? []);
  const pct = planned > 0 ? Math.min(100, Math.round((done / planned) * 100)) : 0;
  const chip = "flex h-9 items-center rounded-lg border border-zinc-200 bg-white shadow-sm";

  return (
    <div className="flex items-center gap-2" data-testid="metrics-bar">
      <div
        className={`${chip} gap-2 px-2.5`}
        title={`Deep work: ${done.toFixed(1)} of ${planned.toFixed(1)} planned hours done`}
      >
        <Target className="h-4 w-4 shrink-0 text-indigo-500" aria-hidden />
        <div className="flex flex-col gap-1">
          <span className="whitespace-nowrap text-xs leading-none text-zinc-500 tabular">
            {!compact && "Deep work "}
            <strong className="font-semibold text-zinc-900">{done.toFixed(1)}</strong>
            <span className="text-zinc-400">/</span>
            {planned.toFixed(1)}h
          </span>
          {!compact && (
            <div
              className="h-1 w-24 overflow-hidden rounded-full bg-zinc-100"
              role="progressbar"
              aria-label="Deep work progress"
              aria-valuenow={pct}
              aria-valuemin={0}
              aria-valuemax={100}
            >
              <div className="h-full rounded-full bg-indigo-500 transition-all" style={{ width: `${pct}%` }} />
            </div>
          )}
        </div>
      </div>
      <div
        className={`${chip} gap-1.5 px-2.5 text-xs text-zinc-500`}
        title="Days in a row with the shutdown ritual done"
      >
        <Flame className={`h-4 w-4 shrink-0 ${streak ? "text-orange-500" : "text-zinc-300"}`} aria-hidden />
        <strong className="font-semibold text-zinc-900 tabular">{streak ?? 0}</strong>
        <span className={compact ? "sr-only" : ""}>day streak</span>
      </div>
    </div>
  );
}
