import { useCallback, useMemo, useState } from "react";
import { RotateCcw } from "lucide-react";
import type { Block } from "../../types";
import { api, errorMessage } from "../../api/client";
import { blockMinutes, formatDuration } from "../../lib/blocks";
import { useToast } from "../toast/toastContext";
import { INBOX_DRAG_TYPE, type InboxDragPayload } from "../SidePanel/inboxDrag";
import { BlockCard, GhostBlock } from "./Block";
import { EditBlockDialog } from "./EditBlockDialog";
import { HourRangeControl } from "./HourRangeControl";
import { minutesToY, pxPerMinute, yToMinutes as yToMin } from "./snap";
import { useBlockPersistence } from "./useBlockPersistence";
import { useHourRange } from "./useHourRange";
import { usePointerDrag } from "./usePointerDrag";

/** Default length for a click-created block, matching Outlook/Google Calendar. */
const CLICK_BLOCK_MINUTES = 60;
const HOUR_HEIGHT_PX = 80;
/** Space above the first hour line so its label isn't cut off. */
const GRID_TOP_PAD_PX = 12;

interface ScheduleGridProps {
  date: string;
  blocks: Block[];
  onBlocksChange: (blocks: Block[]) => void;
  /** An inbox item was dropped on the grid and became this block. */
  onInboxPromoted?: (itemId: number, block: Block) => void;
  refresh?: () => Promise<void> | void;
}

export function ScheduleGrid({
  date,
  blocks,
  onBlocksChange,
  onInboxPromoted,
  refresh,
}: ScheduleGridProps) {
  const toast = useToast();
  const hours = useHourRange();
  const { startHour, endHour } = hours;
  const [selectedBlock, setSelectedBlock] = useState<Block | null>(null);
  const [dropActive, setDropActive] = useState(false);
  const persistence = useBlockPersistence({ date, blocks, onBlocksChange, refresh });

  const gridHeight = (endHour - startHour) * HOUR_HEIGHT_PX;
  const pxPerMin = pxPerMinute(gridHeight, startHour, endHour);
  const yToMinutes = useCallback(
    (y: number) => yToMin(y - GRID_TOP_PAD_PX, startHour, pxPerMin),
    [startHour, pxPerMin]
  );
  const toY = (minutes: number) => GRID_TOP_PAD_PX + minutesToY(minutes, startHour, pxPerMin);

  const drag = usePointerDrag({
    pxPerMin,
    yToMinutes,
    onCreate: (s, e) => persistence.create(s, e),
    onMove: (id, s, e) => {
      const block = persistence.blocksRef.current.find((b) => b.id === id);
      if (block) persistence.move(block, s, e);
    },
    onClickAt: async (anchorMin) => {
      // Click in an empty area: create a default-length block and open the
      // editor straight away so the title can be typed — Outlook/Google behaviour.
      const created = await persistence.create(anchorMin, anchorMin + CLICK_BLOCK_MINUTES);
      if (created) setSelectedBlock(created);
    },
    onTooShort: () => toast.show("Block too short — drag at least one slot", { kind: "error" }),
  });

  const hourMarks = useMemo(() => {
    const marks: number[] = [];
    for (let h = startHour; h <= endHour; h++) marks.push(h * 60);
    return marks;
  }, [startHour, endHour]);

  const plannedMinutes = blocks.reduce((sum, b) => {
    const { start, end } = blockMinutes(b);
    return sum + (end - start);
  }, 0);

  // Prefer the list's copy so the editor sees changes made while it is open.
  const selected = selectedBlock
    ? (blocks.find((b) => b.id === selectedBlock.id) ?? selectedBlock)
    : null;

  const redraw = async () => {
    try {
      const bundle = await api.redraw(date, new Date().toISOString());
      onBlocksChange(bundle.blocks);
      toast.show("Plan redrawn from now");
    } catch (e) {
      toast.show(errorMessage(e, "Could not redraw the plan"), { kind: "error" });
    }
  };

  const onDrop = async (e: React.DragEvent) => {
    setDropActive(false);
    const raw = e.dataTransfer.getData(INBOX_DRAG_TYPE);
    if (!raw) return;
    e.preventDefault();
    const item = JSON.parse(raw) as InboxDragPayload;
    const startMin = yToMinutes(drag.localY(e.clientY));
    if (!Number.isFinite(startMin)) return;
    const block = await persistence.promote(item.id, item.text, startMin, startMin + CLICK_BLOCK_MINUTES);
    if (block) onInboxPromoted?.(item.id, block);
  };

  return (
    <section className="card flex h-full min-h-0 flex-col overflow-hidden" aria-label="Schedule">
      <header className="flex items-center justify-between gap-3 border-b border-zinc-100 px-3 py-2.5 sm:px-4 sm:py-3">
        <div className="min-w-0">
          <h2 className="section-title text-sm">Schedule</h2>
          <p className="truncate text-xs text-zinc-500 tabular">
            {blocks.length === 0 ? (
              "Click or drag on the grid to add a block"
            ) : (
              <>
                {blocks.length} {blocks.length === 1 ? "block" : "blocks"} · {formatDuration(plannedMinutes)}
                <span className="hidden sm:inline"> planned</span>
              </>
            )}
          </p>
        </div>
        <div className="flex shrink-0 items-center gap-2">
          <HourRangeControl
            startHour={startHour}
            endHour={endHour}
            error={hours.error}
            onStartChange={hours.applyStart}
            onEndChange={hours.applyEnd}
          />
          <button
            type="button"
            className="btn btn-secondary btn-sm"
            onClick={redraw}
            title="Move unfinished blocks so the rest of the plan starts from now"
          >
            <RotateCcw className="h-3.5 w-3.5" aria-hidden />
            <span className="sr-only sm:not-sr-only">Redraw from now</span>
          </button>
        </div>
      </header>

      <div
        ref={drag.containerRef}
        className={`scroll-thin relative min-h-[400px] flex-1 overflow-y-auto touch-none transition-colors ${dropActive ? "bg-indigo-50/60" : ""}`}
        data-testid="schedule-grid"
        onPointerMove={drag.handlePointerMove}
        onPointerUp={drag.handlePointerUp}
        onPointerCancel={drag.handlePointerCancel}
        onPointerDown={(e) => {
          // Skip create when the press is on an existing block — the block
          // uses `data-block` so this selector matches all block hits
          // (including resize handles and the inline × button).
          if ((e.target as HTMLElement).closest("[data-block]")) return;
          drag.handlePointerDown(e, "create");
        }}
        onDragOver={(e) => {
          if (!e.dataTransfer.types.includes(INBOX_DRAG_TYPE)) return;
          e.preventDefault();
          e.dataTransfer.dropEffect = "copy";
          if (!dropActive) setDropActive(true);
        }}
        onDragLeave={(e) => {
          if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setDropActive(false);
        }}
        onDrop={onDrop}
      >
        <div className="relative cursor-cell" style={{ height: gridHeight + GRID_TOP_PAD_PX * 2 }}>
          {hourMarks.map((m) => (
            <div key={m} aria-hidden>
              <div
                className="absolute left-14 right-0 border-t border-zinc-200"
                style={{ top: toY(m) }}
              />
              <span
                className="absolute left-0 w-12 -translate-y-1/2 pr-2 text-right text-[11px] font-medium text-zinc-400 tabular"
                style={{ top: toY(m) }}
              >
                {String(Math.floor(m / 60) % 24).padStart(2, "0")}:00
              </span>
              {m < endHour * 60 && (
                <div
                  className="absolute left-14 right-0 border-t border-dashed border-zinc-100"
                  style={{ top: toY(m + 30) }}
                />
              )}
            </div>
          ))}

          {blocks.map((block) => {
            const { start, end } = blockMinutes(block);
            return (
              <BlockCard
                key={block.id}
                block={block}
                top={toY(start)}
                height={(end - start) * pxPerMin}
                onClick={() => setSelectedBlock(block)}
                onDelete={() => persistence.remove(block)}
                onPointerDownBody={(e) => {
                  e.stopPropagation();
                  drag.handlePointerDown(e, "move", block.id, start, end);
                }}
                onPointerDownTop={(e) => {
                  e.stopPropagation();
                  drag.handlePointerDown(e, "resize-top", block.id, start, end);
                }}
                onPointerDownBottom={(e) => {
                  e.stopPropagation();
                  drag.handlePointerDown(e, "resize-bottom", block.id, start, end);
                }}
              />
            );
          })}

          {drag.drag && (
            <GhostBlock
              top={toY(drag.drag.startMinutes)}
              height={(drag.drag.endMinutes - drag.drag.startMinutes) * pxPerMin}
            />
          )}
        </div>
      </div>

      {selected && (
        <EditBlockDialog
          key={selected.id}
          block={selected}
          blocks={blocks}
          onClose={() => setSelectedBlock(null)}
          onDelete={persistence.remove}
          onSaved={async (updated, movedDay) => {
            setSelectedBlock(null);
            // A block moved to another date leaves this day; re-fetch rather
            // than patch the list by hand.
            if (movedDay && refresh) await refresh();
            else persistence.upsert(updated);
          }}
        />
      )}
    </section>
  );
}
