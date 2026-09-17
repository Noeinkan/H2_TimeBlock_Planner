import { useEffect, useState } from "react";
import { api, onUnauthorized } from "./api/client";
import { Login } from "./components/Login";
import { DateHeader } from "./components/DateHeader";
import { MetricsBar } from "./components/MetricsBar";
import { ScheduleGrid } from "./components/ScheduleGrid/ScheduleGrid";
import { SidePanel } from "./components/SidePanel/SidePanel";
import { useToast } from "./components/toast/toastContext";
import { useDayBundle } from "./hooks/useDayBundle";
import { useStats } from "./hooks/useStats";
import { londonDateStr } from "./lib/tz";

type Tab = "schedule" | "side";

export default function App() {
  const toast = useToast();
  const [authed, setAuthed] = useState<boolean | null>(null);
  const [date, setDate] = useState(londonDateStr());
  const [tab, setTab] = useState<Tab>(() => (window.location.hash === "#side" ? "side" : "schedule"));

  // Only fetch the day bundle when we know we have a session; this avoids
  // a 401 race that briefly renders "Not authenticated" inside the app shell.
  const { bundle, patch, error, refresh } = useDayBundle(authed === true ? date : null);
  const { stats, refresh: refreshStats } = useStats(authed === true ? "7d" : null);

  useEffect(() => {
    const url = tab === "side" ? "#side" : window.location.pathname + window.location.search;
    window.history.replaceState(null, "", url);
  }, [tab]);

  // Any 401 from a data fetch (other than login) means the session is gone
  // or invalid. Drop the auth state so the login screen reappears instead
  // of leaving the user stranded with a "Not authenticated" body inside the
  // app shell.
  useEffect(() => onUnauthorized(() => setAuthed(false)), []);

  // Bootstrap auth from the existing session cookie. Without this the app
  // stays stuck on the "Loading…" branch forever on hard refresh — nothing
  // else ever moves authed off `null`. We swallow errors so an unauthenticated
  // 401 from /api/auth/me simply falls through to the Login screen.
  useEffect(() => {
    let cancelled = false;
    api
      .me()
      .then(() => !cancelled && setAuthed(true))
      .catch(() => !cancelled && setAuthed(false));
    return () => {
      cancelled = true;
    };
  }, []);

  if (authed === null) {
    return (
      <div className="min-h-screen flex items-center justify-center text-stone-500" role="status">
        Loading…
      </div>
    );
  }

  if (!authed) {
    return <Login onSuccess={() => setAuthed(true)} />;
  }

  return (
    <div className="min-h-screen flex flex-col">
      <header className="border-b border-stone-200 bg-white px-4 py-3">
        <div className="max-w-7xl mx-auto flex flex-col lg:flex-row lg:items-center lg:justify-between gap-2">
          <DateHeader date={date} onDateChange={setDate} />
          <MetricsBar blocks={bundle?.blocks ?? null} streak={stats?.streak ?? null} />
        </div>
      </header>

      <div className="lg:hidden flex border-b border-stone-200" role="tablist">
        <button
          type="button"
          role="tab"
          aria-selected={tab === "schedule"}
          className={`flex-1 py-2 text-sm ${tab === "schedule" ? "bg-stone-100 font-medium" : ""}`}
          onClick={() => setTab("schedule")}
        >
          Schedule
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={tab === "side"}
          className={`flex-1 py-2 text-sm border-l ${tab === "side" ? "bg-stone-100 font-medium" : ""}`}
          onClick={() => setTab("side")}
        >
          Side panel
        </button>
      </div>

      <main className="flex-1 max-w-7xl mx-auto w-full p-4">
        {error && !bundle && (
          <div className="flex flex-col items-center gap-3 py-16 text-center" role="alert">
            <p className="text-red-600">{error}</p>
            <button type="button" className="px-3 py-1.5 border rounded" onClick={() => refresh()}>
              Try again
            </button>
          </div>
        )}
        {!error && !bundle && (
          <p className="text-stone-500" role="status">
            Loading day…
          </p>
        )}
        {bundle && (
          <div className="grid lg:grid-cols-[1fr_360px] gap-4 h-full">
            <div className={tab === "side" ? "hidden lg:block" : ""}>
              <ScheduleGrid
                date={date}
                blocks={bundle.blocks}
                onBlocksChange={(blocks) => patch({ blocks })}
                onInboxPromoted={(itemId, block) =>
                  patch((prev) => ({
                    inbox: prev.inbox.map((i) =>
                      i.id === itemId
                        ? { ...i, triaged_at: new Date().toISOString(), promoted_block_id: block.id }
                        : i
                    ),
                  }))
                }
                refresh={refresh}
              />
            </div>
            <div className={tab === "schedule" ? "hidden lg:block" : ""}>
              <SidePanel
                date={date}
                bundle={bundle}
                onBundlePatch={patch}
                onShutdownComplete={(streak) => {
                  refreshStats();
                  toast.show(`Shutdown recorded — ${streak}-day streak`, { kind: "success" });
                }}
              />
            </div>
          </div>
        )}
      </main>
    </div>
  );
}
