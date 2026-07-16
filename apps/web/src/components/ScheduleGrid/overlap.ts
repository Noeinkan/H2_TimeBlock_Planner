import type { Block } from "../../types";
import { minutesFromMidnightLondon } from "../../lib/tz";

export function blocksOverlap(
  blocks: Block[],
  startMin: number,
  endMin: number,
  excludeId?: number
): Block | null {
  for (const b of blocks) {
    if (excludeId && b.id === excludeId) continue;
    const bs = minutesFromMidnightLondon(b.start_utc);
    const be = minutesFromMidnightLondon(b.end_utc);
    if (startMin < be && bs < endMin) return b;
  }
  return null;
}
