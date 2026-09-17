import type { Block } from "../types";
import { deepHours } from "../lib/blocks";

interface MetricsBarProps {
  /** Blocks of the day on screen; null while it loads. */
  blocks: Block[] | null;
  /** Consecutive shut-down days up to today; null while unknown. */
  streak: number | null;
}

export function MetricsBar({ blocks, streak }: MetricsBarProps) {
  // Computed from the blocks on screen so the numbers move as soon as a block
  // is marked done, instead of waiting for the next stats fetch.
  const { planned, done } = deepHours(blocks ?? []);

  return (
    <div className="flex flex-wrap gap-3 text-sm text-stone-600" data-testid="metrics-bar">
      <span>
        Deep: <strong>{done.toFixed(1)}</strong> / {planned.toFixed(1)} h
      </span>
      <span>
        Streak: <strong>{streak ?? 0}</strong> days
      </span>
    </div>
  );
}
