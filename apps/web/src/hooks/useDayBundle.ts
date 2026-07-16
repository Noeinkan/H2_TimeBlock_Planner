import { useCallback, useEffect, useState } from "react";
import { api } from "../api/client";
import type { DayBundle } from "../types";

export function useDayBundle(date: string | null) {
  const [bundle, setBundle] = useState<DayBundle | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const refresh = useCallback(async () => {
    if (!date) return;
    setLoading(true);
    setError(null);
    try {
      const data = await api.getDay(date);
      setBundle(data);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Failed to load day");
    } finally {
      setLoading(false);
    }
  }, [date]);

  useEffect(() => {
    refresh();
  }, [refresh]);

  return { bundle, setBundle, loading, error, refresh };
}
