import { useEffect, useState } from "react";
import { api, onUnauthorized } from "./api/client";
import { Login } from "./components/Login";
import { DateHeader } from "./components/DateHeader";
import { MetricsBar } from "./components/MetricsBar";
import { DaySkeleton, FullPageSpinner, LoadError } from "./components/LoadingStates";
import { ScheduleGrid } from "./components/ScheduleGrid/ScheduleGrid";
import { SidePanel } from "./components/SidePanel/SidePanel";
import { useToast } from "./components/toast/toastContext";
import { LogoMark } from "./components/ui/LogoMark";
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
  // stays stuck on the loading branch forever on hard refresh — nothing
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

  if (authed === null) return <FullPageSpinner />;
  if (!authed) return <Login onSuccess={() => setAuthed(true)} />;

  return (
    <div className="flex h-dvh flex-col">
      <header className="z-30 border-b border-zinc-200/80 bg-white/90 backdrop-blur">
        <div className="mx-auto flex max-w-[1440px] items-center gap-2 px-3 py-2.5 sm:gap-4 sm:px-6">
          <div className="flex shrink-0 items-center gap-2 sm:border-r sm:border-zinc-200 sm:pr-4">
            <LogoMark className="h-7 w-7" />
            <span className="hidden text-sm font-semibold tracking-tight text-zinc-900 md:inline">TimeBlock</span>
          </div>
          <div className="min-w-0 flex-1">
            <DateHeader date={date} onDateChange={setDate} />
          </div>
          <div className="hidden sm:block">
            <MetricsBar blocks={bundle?.blocks ?? null} streak={stats?.streak ?? null} />
          </div>
        </div>
        <div className="flex items-center gap-2 px-3 pb-2.5 lg:hidden">
          <div className="segmented grid flex-1 grid-cols-2" role="tablist" aria-label="View">
            <button type="button" role="tab" aria-selected={tab === "schedule"} onClick={() => setTab("schedule")}>
              Schedule
            </button>
            <button type="button" role="tab" aria-selected={tab === "side"} onClick={() => setTab("side")}>
              Priorities
            </button>
          </div>
          <div className="sm:hidden">
            <MetricsBar blocks={bundle?.blocks ?? null} streak={stats?.streak ?? null} compact />
          </div>
        </div>
      </header>

      <main className="mx-auto min-h-0 w-full max-w-[1440px] flex-1 p-3 sm:p-4 lg:px-6">
        {!bundle && error && <LoadError message={error} onRetry={() => refresh()} />}
        {!bundle && !error && <DaySkeleton />}
        {bundle && (
          <div className="grid h-full gap-4 lg:grid-cols-[minmax(0,1fr)_360px]">
            <div className={`min-h-0 ${tab === "side" ? "hidden lg:block" : ""}`}>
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
            <div
              className={`scroll-thin min-h-0 overflow-y-auto lg:-mr-2 lg:pr-2 ${tab === "schedule" ? "hidden lg:block" : ""}`}
            >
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
