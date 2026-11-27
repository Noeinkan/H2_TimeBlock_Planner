import { useCallback, useEffect, useRef, useState } from "react";
import { api, onUnauthorized } from "./api/client";
import { Login } from "./components/Login";
import { DateHeader } from "./components/DateHeader";
import { MetricsBar } from "./components/MetricsBar";
import { SyncControl } from "./components/SyncControl";
import { ScheduleGrid } from "./components/ScheduleGrid/ScheduleGrid";
import { LinearIssues } from "./components/SidePanel/LinearIssues";
import { SidePanel } from "./components/SidePanel/SidePanel";
import { useDayBundle } from "./hooks/useDayBundle";
import { useStats } from "./hooks/useStats";
import { londonDateStr } from "./lib/tz";
import type { ToastAction } from "./types";

type Tab = "schedule" | "side";

type ToastKind = "info" | "error" | "overlap" | "server-error";

interface Toast {
  id: number;
  msg: string;
  type: ToastKind;
  requestId?: string;
  durationMs: number;
  action?: ToastAction;
}

const DEFAULT_TOAST_MS = 4000;
const LONG_TOAST_MS = 8000;

export default function App() {
  const [authed, setAuthed] = useState<boolean | null>(null);
  const [date, setDate] = useState(londonDateStr());
  const [tab, setTab] = useState<Tab>(() =>
    window.location.hash === "#side" ? "side" : "schedule"
  );
  const [toasts, setToasts] = useState<Toast[]>([]);
  const [promoteInboxId, setPromoteInboxId] = useState<number | null>(null);

  // Only fetch the day bundle when we know we have a session; this avoids
  // a 401 race that briefly renders "Not authenticated" inside the app shell.
  const { bundle, setBundle, loading, error, refresh } = useDayBundle(
    authed === true ? date : null
  );
  const stats = useStats(authed === true ? "7d" : null);

  useEffect(() => {
    window.location.hash = tab === "side" ? "#side" : "";
  }, [tab]);

  // Any 401 from a data fetch (other than login) means the session is gone
  // or invalid. Drop the auth state so the login screen reappears instead
  // of leaving the user stranded with a "Not authenticated" body inside the
  // app shell.
  useEffect(() => {
    return onUnauthorized(() => setAuthed(false));
  }, []);

  // Bootstrap auth from the existing session cookie. Without this the app
  // stays stuck on the "Loading…" branch forever on hard refresh — nothing
  // else ever moves authed off `null`. We swallow errors so an unauthenticated
  // 401 from /api/auth/me simply falls through to the Login screen.
  useEffect(() => {
    let cancelled = false;
    api
      .me()
      .then(() => {
        if (!cancelled) setAuthed(true);
      })
      .catch(() => {
        if (!cancelled) setAuthed(false);
      });
    return () => {
      cancelled = true;
    };
  }, []);

  const toastIdRef = useRef(0);

  const showToast = useCallback(
    (msg: string, kind: ToastKind = "info", requestId?: string, action?: ToastAction) => {
      toastIdRef.current += 1;
      const id = toastIdRef.current;
      const isLong =
        kind === "overlap" || kind === "server-error" || kind === "error";
      const durationMs = action ? LONG_TOAST_MS : isLong ? LONG_TOAST_MS : DEFAULT_TOAST_MS;
      if (kind === "server-error") {
        // 5xx — log so we can grep the browser console with the request id.
        console.error(`[server-error ${requestId ?? "no-req-id"}] ${msg}`);
      }
      setToasts((prev) => [...prev, { id, msg, type: kind, requestId, durationMs, action }]);
    },
    []
  );

  const dismissToast = useCallback((id: number) => {
    setToasts((prev) => prev.filter((t) => t.id !== id));
  }, []);

  if (authed === null) {
    return <div className="min-h-screen flex items-center justify-center">Loading…</div>;
  }

  if (!authed) {
    return <Login onSuccess={() => setAuthed(true)} />;
  }

  return (
      <div className="min-h-screen flex flex-col overflow-x-hidden">
      <header className="border-b border-stone-200 bg-white px-4 py-3">
        <div className="max-w-7xl mx-auto flex flex-col lg:flex-row lg:items-center lg:justify-between gap-2">
          <DateHeader date={date} onDateChange={setDate} />
          <MetricsBar stats={stats} date={date} />
          <SyncControl
            onToast={(msg, type) => showToast(msg, type ?? "info")}
            onSynced={() => void refresh()}
          />
        </div>
      </header>

      <div className="lg:hidden flex border-b border-stone-200">
        <button
          type="button"
          className={`flex-1 min-h-11 py-2 text-sm ${tab === "schedule" ? "bg-stone-100 font-medium" : ""}`}
          onClick={() => setTab("schedule")}
        >
          Schedule
        </button>
        <button
          type="button"
          className={`flex-1 min-h-11 py-2 text-sm border-l ${tab === "side" ? "bg-stone-100 font-medium" : ""}`}
          onClick={() => setTab("side")}
        >
          Side panel
        </button>
      </div>

      <main className="flex-1 max-w-7xl mx-auto w-full p-4 min-w-0">
        {loading && bundle?.date !== date && <p className="text-stone-500">Loading day…</p>}
        {error && <p className="text-red-600">{error}</p>}
        {bundle && bundle.date === date && (
          <div className="grid lg:grid-cols-[minmax(0,1fr)_minmax(0,360px)] gap-4 h-full min-w-0">
            <div className={`min-w-0 ${tab === "side" ? "hidden lg:block" : ""}`}>
              <div className="lg:hidden mb-3">
                <LinearIssues onToast={(msg, type) => showToast(msg, type ?? "info")} />
              </div>
              <ScheduleGrid
                date={date}
                blocks={bundle.blocks}
                onBlocksChange={(blocks, forDate) =>
                  setBundle((prev) => {
                    if (!prev || prev.date !== forDate) return prev;
                    return { ...prev, blocks };
                  })
                }
                onSelectDate={setDate}
                onToast={(msg, type, action) => showToast(msg, type ?? "info", undefined, action)}
                promoteInboxId={promoteInboxId}
                onPromoteDone={() => setPromoteInboxId(null)}
                refresh={refresh}
              />
            </div>
            <div className={`min-w-0 ${tab === "schedule" ? "hidden lg:block" : ""}`}>
              <SidePanel
                date={date}
                bundle={bundle}
                onBundleChange={(update) =>
                  setBundle((prev) => (prev ? update(prev) : prev))
                }
                onInboxDragStart={setPromoteInboxId}
                onInboxDragEnd={() => setPromoteInboxId(null)}
                onShutdownComplete={() => showToast("Shutdown recorded", "info")}
                onToast={(msg, type) => showToast(msg, type ?? "info")}
              />
            </div>
          </div>
        )}
      </main>

      <div className="fixed bottom-4 right-4 flex flex-col gap-2 z-50 items-end">
        {toasts.map((t) => (
          <ToastView key={t.id} toast={t} onDismiss={() => dismissToast(t.id)} />
        ))}
      </div>
    </div>
  );
}

function ToastView({ toast, onDismiss }: { toast: Toast; onDismiss: () => void }) {
  useEffect(() => {
    const handle = setTimeout(onDismiss, toast.durationMs);
    return () => clearTimeout(handle);
  }, [toast.durationMs, onDismiss]);

  const isLong = toast.type === "overlap" || toast.type === "server-error" || toast.type === "error";
  const bg =
    toast.type === "info"
      ? "bg-stone-800"
      : toast.type === "overlap"
        ? "bg-amber-600"
        : "bg-red-600";

  return (
    <div
      className={`px-4 py-2 rounded-lg shadow-lg text-white ${bg} flex items-start gap-3 max-w-sm`}
      role="status"
    >
      <div className="flex-1">
        <div>{toast.msg}</div>
        {toast.requestId && (
          <div className="text-[10px] opacity-70 mt-0.5">req {toast.requestId}</div>
        )}
      </div>
      {toast.action && (
        <button
          type="button"
          onClick={() => {
            void toast.action?.onClick();
            onDismiss();
          }}
          className="text-xs font-semibold underline underline-offset-2 min-h-10 px-1 whitespace-nowrap"
        >
          {toast.action.label}
        </button>
      )}
      {isLong && (
        <button
          type="button"
          onClick={onDismiss}
          className="text-xs underline opacity-90 hover:opacity-100 whitespace-nowrap"
        >
          Dismiss
        </button>
      )}
    </div>
  );
}