import { useState } from "react";

const DEFAULT_START = 5;
const DEFAULT_END = 23;
const START_KEY = "tb_start_hour";
const END_KEY = "tb_end_hour";

function readHour(key: string, fallback: number): number {
  try {
    const v = localStorage.getItem(key);
    const n = v == null ? fallback : Number(v);
    return Number.isInteger(n) && n >= 0 && n <= 24 ? n : fallback;
  } catch {
    return fallback;
  }
}

function writeHour(key: string, value: number) {
  try {
    localStorage.setItem(key, String(value));
  } catch {
    /* private mode or blocked storage: the range just won't persist */
  }
}

/** Visible hour window of the grid, remembered per browser. */
export function useHourRange() {
  const [startHour, setStartHour] = useState(() => readHour(START_KEY, DEFAULT_START));
  const [endHour, setEndHour] = useState(() => readHour(END_KEY, DEFAULT_END));
  const [error, setError] = useState<string | null>(null);

  const applyStart = (raw: number) => {
    if (!Number.isFinite(raw) || raw < 0 || raw > 24) return setError("Start hour must be 0-24");
    if (raw >= endHour) return setError("Start hour must be less than End hour");
    setError(null);
    setStartHour(raw);
    writeHour(START_KEY, raw);
  };

  const applyEnd = (raw: number) => {
    if (!Number.isFinite(raw) || raw < 0 || raw > 24) return setError("End hour must be 0-24");
    if (raw <= startHour) return setError("End hour must be greater than Start hour");
    setError(null);
    setEndHour(raw);
    writeHour(END_KEY, raw);
  };

  return { startHour, endHour, error, applyStart, applyEnd };
}
