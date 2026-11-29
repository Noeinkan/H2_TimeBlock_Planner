import { useMemo, useState } from "react";
import type { Block } from "../../types";
import { blockMinutes } from "../../lib/blocks";

/** Hours always shown in "fit" mode, so an empty day still looks like a workday. */
const FIT_MIN_START = 7;
const FIT_MIN_END = 19;
const STORAGE_KEY = "tb_hour_range";
// Keys from the earlier From/To number inputs, read once for migration.
const LEGACY_START_KEY = "tb_start_hour";
const LEGACY_END_KEY = "tb_end_hour";

export type HourRangeMode = "fit" | "custom";

interface Stored {
  mode: HourRangeMode;
  start: number;
  end: number;
}

const isHour = (n: unknown): n is number => Number.isInteger(n) && (n as number) >= 0 && (n as number) <= 24;

function load(): Stored {
  const fallback: Stored = { mode: "fit", start: 5, end: 23 };
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (raw) {
      const v = JSON.parse(raw) as Partial<Stored>;
      if ((v.mode === "fit" || v.mode === "custom") && isHour(v.start) && isHour(v.end) && v.start < v.end) {
        return v as Stored;
      }
    }
    const legacyStart = Number(localStorage.getItem(LEGACY_START_KEY));
    const legacyEnd = Number(localStorage.getItem(LEGACY_END_KEY));
    if (localStorage.getItem(LEGACY_START_KEY) != null && isHour(legacyStart) && isHour(legacyEnd) && legacyStart < legacyEnd) {
      return { mode: "custom", start: legacyStart, end: legacyEnd };
    }
  } catch {
    /* blocked storage or bad JSON: use the default */
  }
  return fallback;
}

function save(value: Stored) {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(value));
  } catch {
    /* private mode or blocked storage: the range just won't persist */
  }
}

/** Smallest whole-hour window covering the working day, the blocks and (today) the current hour plus the next. */
export function fitHours(blocks: Block[], nowMinute: number | null): { start: number; end: number } {
  let start = FIT_MIN_START;
  let end = FIT_MIN_END;
  for (const b of blocks) {
    const { start: s, end: e } = blockMinutes(b);
    start = Math.min(start, Math.floor(s / 60));
    end = Math.max(end, Math.ceil(e / 60));
  }
  if (nowMinute != null) {
    // Keep a full hour after the current one, so in the evening the now line
    // is not pressed against the bottom edge of the grid.
    start = Math.min(start, Math.floor(nowMinute / 60));
    end = Math.max(end, Math.floor(nowMinute / 60) + 2);
  }
  return { start: Math.max(0, start), end: Math.min(24, end) };
}

/**
 * Visible hour window of the grid. "fit" follows the plan; "custom" is a fixed
 * window. Remembered per browser.
 */
export function useHourRange(blocks: Block[], nowMinute: number | null) {
  const [stored, setStored] = useState<Stored>(load);
  const [error, setError] = useState<string | null>(null);

  const fitted = useMemo(() => fitHours(blocks, nowMinute), [blocks, nowMinute]);
  const { start: startHour, end: endHour } = stored.mode === "fit" ? fitted : stored;

  const update = (next: Stored) => {
    setStored(next);
    save(next);
  };

  const setMode = (mode: HourRangeMode) => {
    setError(null);
    // Switching to custom starts from what is on screen, not a stale window.
    update(mode === "custom" ? { mode, start: startHour, end: endHour } : { ...stored, mode });
  };

  const applyStart = (raw: number) => {
    if (!isHour(raw)) return setError("Start hour must be 0-24");
    if (raw >= endHour) return setError("Start hour must be before the end hour");
    setError(null);
    update({ mode: "custom", start: raw, end: endHour });
  };

  const applyEnd = (raw: number) => {
    if (!isHour(raw)) return setError("End hour must be 0-24");
    if (raw <= startHour) return setError("End hour must be after the start hour");
    setError(null);
    update({ mode: "custom", start: startHour, end: raw });
  };

  return { mode: stored.mode, startHour, endHour, error, setMode, applyStart, applyEnd };
}
