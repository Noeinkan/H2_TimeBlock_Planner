import type { Block, BlockStatus } from "../types";
import { minutesFromMidnightLondon, parseUtc } from "./tz";

/** London wall-clock start/end minutes of a block. */
export function blockMinutes(block: Block): { start: number; end: number } {
  const start = minutesFromMidnightLondon(block.start_utc);
  let end = minutesFromMidnightLondon(block.end_utc);
  // A block ending at midnight reads back as 00:00 of the next day.
  if (end <= start) end += 24 * 60;
  return { start, end };
}

/** Same rule as deep_hours_for_blocks in apps/api/app/services/shutdown.py. */
const DEEP_DONE_STATUSES: readonly BlockStatus[] = ["done", "partial"];

export function deepHours(blocks: Block[]): { planned: number; done: number } {
  let planned = 0;
  let done = 0;
  for (const b of blocks) {
    if (b.category !== "deep") continue;
    const ms = parseUtc(b.end_utc).getTime() - parseUtc(b.start_utc).getTime();
    const hours = ms / 3_600_000;
    planned += hours;
    if (DEEP_DONE_STATUSES.includes(b.status)) done += hours;
  }
  return { planned, done };
}

export function formatDuration(minutes: number): string {
  if (minutes <= 0) return "0m";
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  if (h === 0) return `${m}m`;
  return m === 0 ? `${h}h` : `${h}h ${m}m`;
}
