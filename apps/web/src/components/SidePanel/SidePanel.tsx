import type { DayBundle } from "../../types";
import { TopPriorities } from "./TopPriorities";
import { CaptureInbox } from "./CaptureInbox";
import { NotesField } from "./Notes";
import { ShutdownRitual } from "./ShutdownRitual";

interface SidePanelProps {
  date: string;
  bundle: DayBundle;
  onBundleChange: (bundle: DayBundle) => void;
  onInboxDragStart: (id: number) => void;
  onShutdownComplete: (streak: number) => void;
}

export function SidePanel({
  date,
  bundle,
  onBundleChange,
  onInboxDragStart,
  onShutdownComplete,
}: SidePanelProps) {
  const patch = (partial: Partial<DayBundle>) =>
    onBundleChange({ ...bundle, ...partial });

  return (
    <aside className="flex flex-col gap-4 p-4 bg-stone-50 border border-stone-200 rounded-lg overflow-y-auto max-h-[calc(100vh-8rem)]">
      <TopPriorities
        date={date}
        items={bundle.top_priorities}
        onChange={(top_priorities) => patch({ top_priorities })}
      />
      <CaptureInbox
        date={date}
        items={bundle.inbox}
        onChange={(inbox) => patch({ inbox })}
        onDragStart={onInboxDragStart}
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
        onComplete={onShutdownComplete}
      />
    </aside>
  );
}
