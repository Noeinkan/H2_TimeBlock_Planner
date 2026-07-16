import { useEffect, useState } from "react";
import { api } from "../api/client";
import type { StatsResponse } from "../types";

export function useStats(range: string | null = "7d") {
  const [stats, setStats] = useState<StatsResponse | null>(null);

  useEffect(() => {
    if (!range) return;
    api.stats(range).then(setStats).catch(() => setStats(null));
  }, [range]);

  return stats;
}
