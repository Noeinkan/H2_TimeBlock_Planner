import type { DayBundle } from "../../types";
import { TopPriorities } from "./TopPriorities";
import { CaptureInbox } from "./CaptureInbox";
import { NotesField } from "./Notes";
import { ShutdownRitual } from "./ShutdownRitual";

interface SidePanelProps {
  date: string;
  bundle: DayBundle;
  /** Merge these fields into the latest bundle (not the one rendered here). */
  onBundlePatch: (partial: Partial<DayBundle>) => void;
  onShutdownComplete: (streak: number) => void;
}

export function SidePanel({ date, bundle, onBundlePatch, onShutdownComplete }: SidePanelProps) {
  return (
    <aside className="flex flex-col gap-4 p-4 bg-stone-50 border border-stone-200 rounded-lg overflow-y-auto max-h-[calc(100vh-8rem)]">
      <TopPriorities
        date={date}
        items={bundle.top_priorities}
        onChange={(top_priorities) => onBundlePatch({ top_priorities })}
      />
      <CaptureInbox date={date} items={bundle.inbox} onChange={(inbox) => onBundlePatch({ inbox })} />
      <NotesField
        date={date}
        field="notes"
        label="Notes"
        value={bundle.notes}
        onChange={(notes) => onBundlePatch({ notes })}
      />
      <NotesField
        date={date}
        field="grateful"
        label="Grateful for"
        value={bundle.grateful}
        onChange={(grateful) => onBundlePatch({ grateful })}
      />
      <ShutdownRitual
        date={date}
        done={bundle.shutdown.done}
        onComplete={(streak) => {
          onBundlePatch({ shutdown: { done: true, at: new Date().toISOString() } });
          onShutdownComplete(streak);
        }}
      />
    </aside>
  );
}
