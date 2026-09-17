import { useCallback, useMemo, useState } from "react";
import type { Block } from "../../types";
import { api, errorMessage } from "../../api/client";
import { blockMinutes } from "../../lib/blocks";
import { useToast } from "../toast/toastContext";
import { INBOX_DRAG_TYPE, type InboxDragPayload } from "../SidePanel/inboxDrag";
import { BlockCard, GhostBlock } from "./Block";
import { EditBlockDialog } from "./EditBlockDialog";
import { minutesToY, pxPerMinute, yToMinutes as yToMin } from "./snap";
import { useBlockPersistence } from "./useBlockPersistence";
import { useHourRange } from "./useHourRange";
import { usePointerDrag } from "./usePointerDrag";

/** Default length for a click-created block, matching Outlook/Google Calendar. */
const CLICK_BLOCK_MINUTES = 60;
const SLOT_HEIGHT_PX = 16;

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
  const persistence = useBlockPersistence({ date, blocks, onBlocksChange, refresh });

  const gridHeight = ((endHour - startHour) * 60 * SLOT_HEIGHT_PX) / 15;
  const pxPerMin = pxPerMinute(gridHeight, startHour, endHour);
  const yToMinutes = useCallback((y: number) => yToMin(y, startHour, pxPerMin), [startHour, pxPerMin]);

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

  const slots = useMemo(() => {
    const rows: number[] = [];
    for (let m = startHour * 60; m < endHour * 60; m += 15) rows.push(m);
    return rows;
  }, [startHour, endHour]);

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
    <div className="flex flex-col h-full">
      <div className="flex items-center justify-between mb-2 gap-2 flex-wrap">
        <h2 className="font-serif text-lg">Schedule</h2>
        <div className="flex gap-2 text-sm items-start">
          <button type="button" className="px-2 py-1 border rounded hover:bg-stone-100" onClick={redraw}>
            Redraw from now
          </button>
          <label className="flex items-center gap-1">
            From
            <input
              type="number"
              min={0}
              max={24}
              value={startHour}
              className="w-12 border rounded px-1"
              onChange={(e) => hours.applyStart(Number(e.target.value))}
              aria-invalid={hours.error != null}
              aria-describedby="hour-error"
            />
          </label>
          <label className="flex items-center gap-1">
            To
            <input
              type="number"
              min={0}
              max={24}
              value={endHour}
              className="w-12 border rounded px-1"
              onChange={(e) => hours.applyEnd(Number(e.target.value))}
              aria-invalid={hours.error != null}
              aria-describedby="hour-error"
            />
          </label>
        </div>
      </div>
      {hours.error && (
        <p id="hour-error" className="text-xs text-red-600 mb-1" role="alert">
          {hours.error}
        </p>
      )}

      <div
        ref={drag.containerRef}
        className="relative flex-1 overflow-y-auto border border-stone-300 bg-white rounded-lg touch-none"
        style={{ minHeight: 400 }}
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
          if (e.dataTransfer.types.includes(INBOX_DRAG_TYPE)) e.preventDefault();
        }}
        onDrop={onDrop}
      >
        <div className="relative" style={{ height: gridHeight }}>
          {slots.map((m) => (
            <div
              key={m}
              className="absolute left-0 right-0 border-t border-stone-200 flex"
              style={{ top: minutesToY(m, startHour, pxPerMin), height: SLOT_HEIGHT_PX }}
            >
              {m % 60 === 0 && (
                <span className="w-12 text-[10px] text-stone-500 pl-1 -mt-2">
                  {String(Math.floor(m / 60)).padStart(2, "0")}:00
                </span>
              )}
            </div>
          ))}

          {blocks.map((block) => {
            const { start, end } = blockMinutes(block);
            return (
              <BlockCard
                key={block.id}
                block={block}
                top={minutesToY(start, startHour, pxPerMin)}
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
              top={minutesToY(drag.drag.startMinutes, startHour, pxPerMin)}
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
    </div>
  );
}
