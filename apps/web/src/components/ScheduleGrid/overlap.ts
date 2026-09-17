import type { Block } from "../../types";
import { blockMinutes } from "../../lib/blocks";

export function blocksOverlap(
  blocks: Block[],
  startMin: number,
  endMin: number,
  excludeId?: number
): Block | null {
  for (const b of blocks) {
    if (excludeId && b.id === excludeId) continue;
    const { start, end } = blockMinutes(b);
    if (startMin < end && start < endMin) return b;
  }
  return null;
}
