import { useCallback, useEffect, useRef, useState } from "react";
import { api, errorMessage } from "../api/client";
import type { WeekDay } from "../types";

/** Seven days from `start` (a Monday); null start fetches nothing. */
export function useWeek(start: string | null) {
  const [data, setData] = useState<{ start: string; days: WeekDay[] } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const latest = useRef(0);

  const refresh = useCallback(async () => {
    if (!start) return;
    const seq = ++latest.current;
    setError(null);
    try {
      const res = await api.week(start, 7);
      if (seq === latest.current) setData({ start, days: res.days });
    } catch (e) {
      if (seq === latest.current) setError(errorMessage(e, "Failed to load the week"));
    }
  }, [start]);

  useEffect(() => {
    refresh();
  }, [refresh]);

  return { days: data && data.start === start ? data.days : null, error, refresh };
}
