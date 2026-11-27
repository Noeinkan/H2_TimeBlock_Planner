import { useCallback, useEffect, useRef, useState } from "react";
import { CalendarDays, CalendarRange, ChevronDown, Keyboard, ListTodo, LogOut, MoreHorizontal, Printer } from "lucide-react";
import { api, onUnauthorized } from "./api/client";
import { Login } from "./components/Login";
import { DateHeader } from "./components/DateHeader";
import { MetricsBar } from "./components/MetricsBar";
import { DaySkeleton, FullPageSpinner, LoadError } from "./components/LoadingStates";
import { ScheduleGrid, type ScheduleGridHandle } from "./components/ScheduleGrid/ScheduleGrid";
import { MultiDayScheduleGrid } from "./components/ScheduleGrid/MultiDayScheduleGrid";
import { ShortcutsDialog, type ShortcutHelp } from "./components/ShortcutsDialog";
import { QUICK_CAPTURE_ID } from "./components/SidePanel/CaptureInbox";
import { LinearIssues } from "./components/SidePanel/LinearIssues";
import { SidePanel } from "./components/SidePanel/SidePanel";
import { SyncControl } from "./components/SyncControl";
import { useToast, type ToastAction, type ToastKind } from "./components/toast/toastContext";
import { LogoMark } from "./components/ui/LogoMark";
import { Menu } from "./components/ui/Menu";
import { WeekView } from "./components/Week/WeekView";
import { useDayBundle } from "./hooks/useDayBundle";
import { useKeyboardShortcuts, type ShortcutMap } from "./hooks/useKeyboardShortcuts";
import { useStats } from "./hooks/useStats";
import { useWeek } from "./hooks/useWeek";
import { clearOfflineData } from "./pwa/clearOfflineData";
import { OfflineBanner } from "./pwa/OfflineBanner";
import { formatLongDate, formatShortDate, formatWeekRange, startOfWeek } from "./lib/dates";
import { addDays, londonDateStr } from "./lib/tz";
import type { Block } from "./types";

type View = "day" | "calendar" | "week";
/** On narrow screens the day view shows one pane at a time. */
type Pane = "schedule" | "side";

const VIEW_KEY = "tb_view";

const SHORTCUTS: ShortcutHelp[] = [
  { keys: ["T"], label: "Go to today" },
  { keys: ["←", "→"], label: "Previous / next day (week in week view)" },
  { keys: ["D"], label: "Day view" },
  { keys: ["W"], label: "Week view" },
  { keys: ["N"], label: "New block in the next free slot" },
  { keys: ["C"], label: "Capture a thought to the inbox" },
  { keys: ["P"], label: "Print" },
  { keys: ["?"], label: "Show keyboard shortcuts" },
];

/** Letter shortcuts answer with Caps Lock on too. */
function withUpperCase(map: ShortcutMap): ShortcutMap {
  const out: ShortcutMap = { ...map };
  for (const [key, fn] of Object.entries(map)) if (/^[a-z]$/.test(key)) out[key.toUpperCase()] = fn;
  return out;
}

function loadView(): View {
  try {
    const saved = localStorage.getItem(VIEW_KEY);
    if (saved === "week") return "week";
    if (saved === "calendar" || saved === "3day") return "calendar";
    return "day";
  } catch {
    return "day";
  }
}

export default function App() {
  const toast = useToast();
  const showToast = useCallback(
    (message: string, kind: ToastKind = "info", action?: ToastAction) =>
      toast.show(message, { kind, action }),
    [toast]
  );
  const [authed, setAuthed] = useState<boolean | null>(null);
  const [date, setDate] = useState(londonDateStr());
  const [view, setView] = useState<View>(loadView);
  const [pane, setPane] = useState<Pane>(() => (window.location.hash === "#side" ? "side" : "schedule"));
  const [linearOpen, setLinearOpen] = useState(false);
  const [showShortcuts, setShowShortcuts] = useState(false);
  const gridRef = useRef<ScheduleGridHandle>(null);
  const today = londonDateStr();
  const weekStart = startOfWeek(date);

  // Only fetch when we know we have a session; this avoids a 401 race that
  // briefly renders "Not authenticated" inside the app shell.
  const { bundle, patch, error, refresh } = useDayBundle(authed === true && view !== "week" ? date : null);
  const week = useWeek(authed === true && view === "week" ? weekStart : null);
  const { stats, refresh: refreshStats } = useStats(authed === true ? "7d" : null);

  useEffect(() => {
    const url = pane === "side" ? "#side" : window.location.pathname + window.location.search;
    window.history.replaceState(null, "", url);
  }, [pane]);

  useEffect(() => {
    try {
      localStorage.setItem(VIEW_KEY, view);
    } catch {
      /* not persisted in private mode */
    }
  }, [view]);

  useEffect(() => {
    if (!authed) {
      document.title = "TimeBlock Planner";
      return;
    }
    const label = view === "week" ? `Week of ${formatWeekRange(weekStart)}` : formatShortDate(date);
    document.title = `${label} · TimeBlock`;
  }, [authed, date, view, weekStart]);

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

  const step = view === "week" ? 7 : 1;
  const openDay = (d: string) => {
    setDate(d);
    setView("day");
    setPane("schedule");
  };

  useKeyboardShortcuts(
    withUpperCase({
      t: () => setDate(londonDateStr()),
      ArrowLeft: () => setDate((d) => addDays(d, -step)),
      ArrowRight: () => setDate((d) => addDays(d, step)),
      d: () => setView("day"),
      w: () => setView("week"),
      n: () => {
        setPane("schedule");
        if (view !== "week") gridRef.current?.addBlock();
        else openDay(date);
      },
      c: () => {
        if (view === "week") setView("day");
        setPane("side");
        // The field may only become visible after the switch renders.
        requestAnimationFrame(() => document.getElementById(QUICK_CAPTURE_ID)?.focus());
      },
      p: () => window.print(),
      "?": () => setShowShortcuts(true),
    }),
    authed === true
  );

  const signOut = async () => {
    try {
      await api.logout();
    } catch {
      /* the session is dropped locally either way */
    }
    // Days kept for offline reading must not outlive the session on a shared device.
    await clearOfflineData();
    setAuthed(false);
  };

  if (authed === null) return <FullPageSpinner />;
  if (!authed) return <Login onSuccess={() => setAuthed(true)} />;

  const onInboxPromoted = (itemId: number, block: Block) =>
    patch((prev) => ({
      inbox: prev.inbox.map((item) =>
        item.id === itemId
          ? { ...item, triaged_at: new Date().toISOString(), promoted_block_id: block.id }
          : item
      ),
    }));

  const menu = (
    <Menu
      label="More actions"
      trigger={<MoreHorizontal className="h-5 w-5" aria-hidden />}
      items={[
        { label: "Print", icon: Printer, shortcut: "P", onSelect: () => window.print() },
        { label: "Keyboard shortcuts", icon: Keyboard, shortcut: "?", onSelect: () => setShowShortcuts(true) },
        ...(import.meta.env.DEV ? [] : [null, { label: "Sign out", icon: LogOut, onSelect: signOut }]),
      ]}
    />
  );

  const viewSwitch = (
    <div className="segmented" role="group" aria-label="View">
      <button type="button" aria-pressed={view === "day"} onClick={() => setView("day")} title="Day view (D)">
        <CalendarDays className="mr-1.5 inline h-3.5 w-3.5 align-[-2px]" aria-hidden />
        Day
      </button>
      <button type="button" aria-pressed={view === "calendar"} onClick={() => setView("calendar")}>
        Calendar
      </button>
      <button type="button" aria-pressed={view === "week"} onClick={() => setView("week")} title="Week view (W)">
        <CalendarRange className="mr-1.5 inline h-3.5 w-3.5 align-[-2px]" aria-hidden />
        Week
      </button>
    </div>
  );

  return (
    <div className="flex h-dvh flex-col print:block print:h-auto">
      <header className="z-30 border-b border-zinc-200/80 bg-white/90 backdrop-blur print:hidden">
        <div className="mx-auto flex max-w-[1680px] items-center gap-2 px-3 py-2.5 sm:gap-4 sm:px-6">
          <div className="flex shrink-0 items-center gap-2 sm:border-r sm:border-zinc-200 sm:pr-4">
            <LogoMark className="h-7 w-7" />
            <span className="hidden text-sm font-semibold tracking-tight text-zinc-900 md:inline">TimeBlock</span>
          </div>
          <div className="min-w-0 flex-1">
            <DateHeader
              date={date}
              onDateChange={setDate}
              step={step}
              title={view === "week" ? formatWeekRange(weekStart) : undefined}
            />
          </div>
          <div className="hidden lg:block">{viewSwitch}</div>
          {view !== "week" && (
            <div className="hidden sm:block">
              <MetricsBar blocks={bundle?.blocks ?? null} streak={stats?.streak ?? null} />
            </div>
          )}
          {menu}
        </div>
        <div className="flex items-center gap-2 px-3 pb-2.5 lg:hidden">
          <div className="segmented grid flex-1 grid-cols-4" role="tablist" aria-label="View">
            <button
              type="button"
              role="tab"
              aria-selected={view === "day" && pane === "schedule"}
              onClick={() => openDay(date)}
            >
              Day
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={view === "calendar" && pane === "schedule"}
              onClick={() => {
                setView("calendar");
                setPane("schedule");
              }}
            >
              Calendar
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={view !== "week" && pane === "side"}
              onClick={() => {
                if (view === "week") setView("day");
                setPane("side");
              }}
            >
              Priorities
            </button>
            <button type="button" role="tab" aria-selected={view === "week"} onClick={() => setView("week")}>
              Week
            </button>
          </div>
          {view !== "week" && (
            <div className="sm:hidden">
              <MetricsBar blocks={bundle?.blocks ?? null} streak={stats?.streak ?? null} compact />
            </div>
          )}
        </div>
        <div className="mx-auto max-w-[1680px] px-3 pb-2 sm:px-6">
          <SyncControl onToast={showToast} onSynced={() => {
            void refresh();
            void week.refresh();
            void refreshStats();
          }} />
        </div>
      </header>
      <OfflineBanner />

      <main className="mx-auto min-h-0 w-full max-w-[1680px] flex-1 p-3 sm:p-4 lg:px-6 print:max-w-none print:p-0">
        <div className="mb-3 hidden items-baseline justify-between border-b border-zinc-300 pb-2 print:flex">
          <h1 className="text-xl font-semibold">
            {view === "week" ? `Week of ${formatWeekRange(weekStart)}` : formatLongDate(date, "")}
          </h1>
          <span className="text-xs text-zinc-500">TimeBlock Planner</span>
        </div>

        {view === "week" && (
          <WeekView
            days={week.days}
            error={week.error}
            onRetry={() => week.refresh()}
            today={today}
            onOpenDay={openDay}
          />
        )}

        {view !== "week" && !bundle && error && <LoadError message={error} onRetry={() => refresh()} />}
        {view !== "week" && !bundle && !error && <DaySkeleton />}
        {view !== "week" && bundle && (
          <div className={`grid h-full gap-3 lg:grid-cols-[minmax(16rem,22%)_minmax(0,1fr)_minmax(15rem,22%)] lg:grid-rows-[minmax(0,1fr)] lg:gap-4 print:grid-cols-[minmax(0,1fr)_34%] print:grid-rows-none print:gap-3 ${pane === "schedule" ? "grid-rows-[auto_minmax(0,1fr)]" : ""}`}>
            <aside aria-label="Linear issues" className={`card min-h-0 min-w-0 flex-col lg:flex print:hidden ${pane === "side" ? "hidden" : "flex"}`}>
              <h2 className="hidden min-h-12 shrink-0 items-center gap-2 border-b border-zinc-100 px-3 text-sm font-semibold text-zinc-900 lg:flex">
                <ListTodo className="h-4 w-4 text-indigo-600" aria-hidden="true" />
                Linear issues
              </h2>
              <button
                type="button"
                className="flex min-h-11 w-full shrink-0 items-center gap-2 rounded-lg px-3 text-sm font-semibold text-zinc-900 lg:hidden"
                aria-expanded={linearOpen}
                aria-controls="linear-issue-list"
                onClick={() => setLinearOpen((open) => !open)}
              >
                  <ListTodo className="h-4 w-4 text-indigo-600" aria-hidden="true" />
                  Linear issues
                  <ChevronDown className={`ml-auto h-4 w-4 text-zinc-500 ${linearOpen ? "rotate-180" : ""}`} aria-hidden="true" />
              </button>
              <div id="linear-issue-list" className={`max-h-[42dvh] min-h-0 flex-1 flex-col px-3 lg:flex lg:max-h-none ${linearOpen ? "flex" : "hidden"}`}>
                <LinearIssues
                  onToast={showToast}
                  onSchedule={async (issue) => {
                    await gridRef.current?.scheduleLinearIssue(issue);
                  }}
                />
              </div>
            </aside>
            <div className={`min-h-0 min-w-0 flex-col print:block ${pane === "side" ? "hidden lg:flex" : "flex"}`}>
              {view === "calendar" ? (
                <MultiDayScheduleGrid
                  ref={gridRef}
                  date={date}
                  blocks={bundle.blocks}
                  onBlocksChange={(blocks, forDate) => {
                    if (forDate === date) patch({ blocks });
                  }}
                  onSelectDate={setDate}
                  onInboxPromoted={onInboxPromoted}
                  onToast={showToast}
                  refresh={refresh}
                />
              ) : <ScheduleGrid
                key={date}
                ref={gridRef}
                date={date}
                blocks={bundle.blocks}
                onBlocksChange={(blocks) => patch({ blocks })}
                onInboxPromoted={onInboxPromoted}
                refresh={refresh}
              />}
            </div>
            <div
              className={`scroll-thin min-h-0 overflow-y-auto lg:-mr-2 lg:pr-2 print:block print:overflow-visible ${pane === "schedule" ? "hidden lg:block" : ""}`}
            >
              <SidePanel
                date={date}
                bundle={bundle}
                onBundlePatch={patch}
                onScheduleInboxItem={(item) => {
                  setPane("schedule");
                  gridRef.current?.scheduleInboxItem(item);
                }}
                onShutdownComplete={(streak) => {
                  refreshStats();
                  toast.show(`Shutdown recorded — ${streak}-day streak`, { kind: "success" });
                }}
              />
            </div>
          </div>
        )}
      </main>

      <ShortcutsDialog open={showShortcuts} onClose={() => setShowShortcuts(false)} shortcuts={SHORTCUTS} />
    </div>
  );
}
