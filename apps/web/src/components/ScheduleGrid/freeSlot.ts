import type { Block } from "../../types";
import { blocksOverlap } from "./overlap";
import { SLOT_MINUTES } from "./snap";

const DAY_END = 24 * 60;

/**
 * First gap of `durations[0]` minutes (falling back to the shorter ones) at or
 * after `fromMinute`, on the 15-minute grid. Null when the rest of the day is
 * full.
 */
export function findFreeSlot(
  blocks: Block[],
  fromMinute: number,
  durations: readonly number[] = [60, 30, 15]
): { start: number; end: number } | null {
  const first = Math.ceil(fromMinute / SLOT_MINUTES) * SLOT_MINUTES;
  for (const duration of durations) {
    for (let start = first; start + duration <= DAY_END; start += SLOT_MINUTES) {
      if (!blocksOverlap(blocks, start, start + duration)) return { start, end: start + duration };
    }
  }
  return null;
}
