import { Heart, NotebookPen } from "lucide-react";
import type { DayBundle, InboxItem } from "../../types";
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
  onScheduleInboxItem?: (item: InboxItem) => void;
}

export function SidePanel({
  date,
  bundle,
  onBundlePatch,
  onShutdownComplete,
  onScheduleInboxItem,
}: SidePanelProps) {
  return (
    <aside className="flex flex-col gap-3" aria-label="Day notes and priorities">
      <TopPriorities
        date={date}
        items={bundle.top_priorities}
        onChange={(top_priorities) => onBundlePatch({ top_priorities })}
      />
      <CaptureInbox
        date={date}
        items={bundle.inbox}
        onChange={(inbox) => onBundlePatch({ inbox })}
        onSchedule={onScheduleInboxItem}
      />
      <NotesField
        date={date}
        field="notes"
        label="Notes"
        icon={<NotebookPen className="h-4 w-4 text-zinc-400" aria-hidden />}
        placeholder="Anything worth keeping from today…"
        value={bundle.notes}
        onChange={(notes) => onBundlePatch({ notes })}
      />
      <NotesField
        date={date}
        field="grateful"
        label="Grateful for"
        icon={<Heart className="h-4 w-4 text-rose-400" aria-hidden />}
        placeholder="One good thing about today"
        value={bundle.grateful}
        onChange={(grateful) => onBundlePatch({ grateful })}
      />
      <ShutdownRitual
        date={date}
        done={bundle.shutdown.done}
        doneAt={bundle.shutdown.at}
        onComplete={(streak) => {
          onBundlePatch({ shutdown: { done: true, at: new Date().toISOString() } });
          onShutdownComplete(streak);
        }}
      />
    </aside>
  );
}
