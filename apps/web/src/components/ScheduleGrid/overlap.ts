import type { Block } from "../../types";
import { minutesFromMidnightLondon, minutesOnDay } from "../../lib/tz";

export function blocksOverlap(
  blocks: Block[],
  startMin: number,
  endMin: number,
  excludeId?: number,
  day?: string
): Block | null {
  for (const b of blocks) {
    if (excludeId != null && b.id === excludeId) continue;
    const bs = day ? minutesOnDay(b.start_utc, day) : minutesFromMidnightLondon(b.start_utc);
    const be = day ? minutesOnDay(b.end_utc, day) : minutesFromMidnightLondon(b.end_utc);
    if (startMin < be && bs < endMin) return b;
  }
  return null;
}
