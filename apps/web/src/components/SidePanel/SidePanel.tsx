import type { DayBundle } from "../../types";
import { TopPriorities } from "./TopPriorities";
import { CaptureInbox } from "./CaptureInbox";
import { NotesField } from "./Notes";
import { ShutdownRitual } from "./ShutdownRitual";
import { LinearIssues } from "./LinearIssues";

interface SidePanelProps {
  date: string;
  bundle: DayBundle;
  /** Apply against the latest bundle so an in-flight edit cannot drop notes. */
  onBundleChange: (update: (bundle: DayBundle) => DayBundle) => void;
  onInboxDragStart: (id: number) => void;
  onInboxDragEnd?: () => void;
  onShutdownComplete: (streak: number) => void;
  onToast?: (msg: string, type?: "error" | "info") => void;
}

export function SidePanel({
  date,
  bundle,
  onBundleChange,
  onInboxDragStart,
  onInboxDragEnd,
  onShutdownComplete,
  onToast,
}: SidePanelProps) {
  const patch = (partial: Partial<DayBundle>) =>
    onBundleChange((current) => ({ ...current, ...partial }));

  return (
    <aside className="flex flex-col gap-4 p-4 bg-stone-50 border border-stone-200 rounded-lg overflow-y-auto max-h-[calc(100vh-8rem)]">
      <TopPriorities
        date={date}
        items={bundle.top_priorities}
        onChange={(top_priorities) => patch({ top_priorities })}
      />
      <LinearIssues onToast={onToast} />
      <CaptureInbox
        date={date}
        items={bundle.inbox}
        onChange={(inbox) => patch({ inbox })}
        onDragStart={onInboxDragStart}
        onDragEnd={onInboxDragEnd}
      />
      <NotesField
        date={date}
        label="Notes"
        value={bundle.notes}
        onChange={(notes) => patch({ notes })}
      />
      <NotesField
        date={date}
        label="Grateful for"
        value={bundle.grateful}
        onChange={(grateful) => patch({ grateful })}
      />
      <ShutdownRitual
        date={date}
        done={bundle.shutdown.done}
        onComplete={(streak) => {
          onBundleChange((current) => ({
            ...current,
            shutdown: { done: true, at: new Date().toISOString() },
          }));
          onShutdownComplete(streak);
        }}
      />
    </aside>
  );
}
