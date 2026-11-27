import type { Block } from "../../types";
import { blockMinutes } from "../../lib/blocks";
import { minutesOnDay } from "../../lib/tz";

export function blocksOverlap(
  blocks: Block[],
  startMin: number,
  endMin: number,
  excludeId?: number,
  day?: string
): Block | null {
  for (const b of blocks) {
    if (excludeId != null && b.id === excludeId) continue;
    const { start, end } = day
      ? { start: minutesOnDay(b.start_utc, day), end: minutesOnDay(b.end_utc, day) }
      : blockMinutes(b);
    if (startMin < end && start < endMin) return b;
  }
  return null;
}
