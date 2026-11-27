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

export function layoutBlocks(blocks: Block[], day?: string) {
  const entries = blocks.map((block) => ({
    block,
    ...(day
      ? { start: minutesOnDay(block.start_utc, day), end: minutesOnDay(block.end_utc, day) }
      : blockMinutes(block)),
    lane: 0,
    lanes: 1,
  }));
  const sorted = [...entries].sort(
    (a, b) => a.start - b.start || b.end - a.end || a.block.id - b.block.id
  );
  let group: typeof entries = [];
  let laneEnds: number[] = [];
  let groupEnd = -Infinity;

  const finishGroup = () => {
    for (const entry of group) entry.lanes = laneEnds.length;
  };

  for (const entry of sorted) {
    if (entry.start >= groupEnd) {
      finishGroup();
      group = [];
      laneEnds = [];
      groupEnd = -Infinity;
    }
    const freeLane = laneEnds.findIndex((end) => end <= entry.start);
    entry.lane = freeLane === -1 ? laneEnds.length : freeLane;
    laneEnds[entry.lane] = entry.end;
    group.push(entry);
    groupEnd = Math.max(groupEnd, entry.end);
  }
  finishGroup();
  return entries;
}
