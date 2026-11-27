import { useCallback, useEffect, useRef, useState } from "react";
import { api, errorMessage } from "../api/client";
import type { DayBundle } from "../types";

export function useDayBundle(date: string | null) {
  const [bundle, setBundle] = useState<DayBundle | null>(null);
  const [error, setError] = useState<string | null>(null);
  // Only the newest request may write: flipping quickly through dates must
  // not let a slow response for an earlier date land on the current one.
  const latest = useRef(0);
  const activeDate = useRef(date);
  activeDate.current = date;

  const refresh = useCallback(async () => {
    if (!date || date !== activeDate.current) return;
    const seq = ++latest.current;
    setError(null);
    try {
      const data = await api.getDay(date);
      if (seq === latest.current && date === activeDate.current) setBundle(data);
    } catch (e) {
      if (seq === latest.current && date === activeDate.current) {
        setError(errorMessage(e, "Failed to load day"));
      }
    }
  }, [date]);

  useEffect(() => {
    refresh();
  }, [refresh]);

  const patch = useCallback(
    (update: Partial<DayBundle> | ((prev: DayBundle) => Partial<DayBundle>)) => {
      setBundle((prev) =>
        prev && prev.date === date
          ? { ...prev, ...(typeof update === "function" ? update(prev) : update) }
          : prev
      );
    },
    [date]
  );

  // A bundle left over from the previous date is not shown as the current one.
  const current = bundle && bundle.date === date ? bundle : null;

  return { bundle: current, patch, error, refresh };
}
