import { useCallback, useEffect, useImperativeHandle, useMemo, useRef, useState, type Ref } from "react";
import { CheckCheck, LayoutTemplate, Plus } from "lucide-react";
import type { Block, InboxItem, LinearIssue } from "../../types";
import { api, errorMessage } from "../../api/client";
import { blockMinutes, formatDuration } from "../../lib/blocks";
import { londonDateStr, minutesFromMidnightLondon, parseUtc } from "../../lib/tz";
import { useNow } from "../../hooks/useNow";
import { useToast } from "../toast/toastContext";
import { Dialog } from "../ui/Dialog";
import { TemplatesDialog } from "../Templates/TemplatesDialog";
import { INBOX_DRAG_TYPE, type InboxDragPayload } from "../SidePanel/inboxDrag";
import { BlockCard, GhostBlock } from "./Block";
import { EditBlockDialog } from "./EditBlockDialog";
import { findFreeSlot } from "./freeSlot";
import { HourRangeControl } from "./HourRangeControl";
import { NowLine } from "./NowLine";
import { slotFromClientPoint } from "./linearDrop";
import { minutesToY, pxPerMinute, yToMinutes as yToMin } from "./snap";
import { useBlockPersistence } from "./useBlockPersistence";
import { layoutBlocks } from "./overlap";
import { useHourRange } from "./useHourRange";
import { usePointerDrag } from "./usePointerDrag";
import { offHoursBands } from "./workHours";

/** Default length for a click-created block, matching Outlook/Google Calendar. */
const CLICK_BLOCK_MINUTES = 60;
const HOUR_HEIGHT_PX = 80;
/** Space above the first hour line so its label isn't cut off. */
const GRID_TOP_PAD_PX = 12;
/** Grid height that fits an A4 page under the print header (CSS px at 96 dpi). */
const PRINT_GRID_MAX_PX = 880;
/** Where a new block goes on a day other than today when nothing says otherwise. */
const DEFAULT_START_MINUTE = 9 * 60;

/** Actions the header, keyboard shortcuts and side panel can trigger on the grid. */
export interface ScheduleGridHandle {
  /** Create a block in the next free slot and open it for editing. */
  addBlock: () => void;
  /** Turn an inbox item into a block in the next free slot. */
  scheduleInboxItem: (item: InboxItem) => void;
  scheduleLinearIssue: (issue: LinearIssue) => Promise<void>;
}

interface ScheduleGridProps {
  date: string;
  blocks: Block[];
  onBlocksChange: (blocks: Block[]) => void;
  /** An inbox item was dropped on the grid and became this block. */
  onInboxPromoted?: (itemId: number, block: Block) => void;
  refresh?: () => Promise<void> | void;
  ref?: Ref<ScheduleGridHandle>;
}

export function ScheduleGrid({
  date,
  blocks,
  onBlocksChange,
  onInboxPromoted,
  refresh,
  ref,
}: ScheduleGridProps) {
  const toast = useToast();
  const now = useNow();
  const isToday = date === londonDateStr(now);
  const nowMinute = isToday ? minutesFromMidnightLondon(now.toISOString()) : null;
  const hours = useHourRange(blocks, nowMinute);
  const { startHour, endHour } = hours;
  const [selectedBlock, setSelectedBlock] = useState<Block | null>(null);
  const [dropActive, setDropActive] = useState(false);
  const [confirmRedraw, setConfirmRedraw] = useState(false);
  const [showTemplates, setShowTemplates] = useState(false);
  const contentRef = useRef<HTMLDivElement>(null);
  const persistence = useBlockPersistence({ date, blocks, onBlocksChange });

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
    contentRef,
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

  const createLinearBlock = (issue: LinearIssue, start: number, end: number) =>
    persistence.create(start, end, {
      title: issue.title.trim().slice(0, 200) || issue.identifier,
      category: "deep",
      linear_issue_id: issue.id,
      linear_identifier: issue.identifier,
    });

  const placeLinear = async (issue: LinearIssue, clientX: number, clientY: number) => {
    const rect = contentRef.current?.getBoundingClientRect();
    if (!rect) return;
    const slot = slotFromClientPoint({
      clientX, clientY, left: rect.left + 56, top: rect.top + GRID_TOP_PAD_PX,
      width: rect.width - 56, height: gridHeight, dates: [date], startHour, endHour, pxPerMin,
      durationMin: CLICK_BLOCK_MINUTES,
    });
    if (!slot) {
      toast.show("Drop the issue on the schedule", { kind: "info" });
      return;
    }
    const block = await createLinearBlock(issue, slot.startMin, slot.startMin + CLICK_BLOCK_MINUTES);
    if (block) toast.show(`${issue.identifier} scheduled`, { kind: "success" });
  };
  const placeLinearRef = useRef(placeLinear);
  placeLinearRef.current = placeLinear;
  useEffect(() => {
    const onDrop = (event: Event) => {
      const detail = (event as CustomEvent).detail as {
        issue?: LinearIssue;
        clientX?: number;
        clientY?: number;
      };
      if (detail?.issue && detail.clientX != null && detail.clientY != null) {
        void placeLinearRef.current(detail.issue, detail.clientX, detail.clientY);
      }
    };
    window.addEventListener("tb-linear-drop", onDrop);
    return () => window.removeEventListener("tb-linear-drop", onDrop);
  }, []);

  const nextFreeSlot = () => {
    const from = nowMinute ?? DEFAULT_START_MINUTE;
    const slot = findFreeSlot(persistence.blocksRef.current, from);
    if (!slot) toast.show("No free slot left in this day", { kind: "error" });
    return slot;
  };

  const addBlock = async () => {
    const slot = nextFreeSlot();
    if (!slot) return;
    const created = await persistence.create(slot.start, slot.end);
    if (created) setSelectedBlock(created);
  };

  const scheduleInboxItem = async (item: InboxItem) => {
    const slot = nextFreeSlot();
    if (!slot) return;
    const block = await persistence.promote(item.id, item.text, slot.start, slot.end);
    if (!block) return;
    onInboxPromoted?.(item.id, block);
    setSelectedBlock(block);
  };

  useImperativeHandle(ref, () => ({
    addBlock,
    scheduleInboxItem,
    scheduleLinearIssue: async (issue) => {
      const slot = nextFreeSlot();
      if (!slot) return;
      const block = await createLinearBlock(issue, slot.start, slot.end);
      if (block) setSelectedBlock(block);
    },
  }));

  // Open each day scrolled to where the action is: the current time today,
  // otherwise the first block.
  const firstBlockMinute = blocks.length ? Math.min(...blocks.map((b) => blockMinutes(b).start)) : null;
  const scrollTarget = nowMinute ?? firstBlockMinute;
  // The target sits a third of the way down the visible area, as calendar apps
  // do. Panels around the grid can still change its height after the first
  // paint; until the user scrolls, every resize re-applies the target so the
  // browser's clamp at that first height does not stick.
  const scrollTargetRef = useRef<number | null>(null);
  scrollTargetRef.current = scrollTarget == null ? null : toY(scrollTarget);
  useEffect(() => {
    const el = drag.containerRef.current;
    if (!el || scrollTargetRef.current == null) return;
    const apply = () => {
      if (scrollTargetRef.current != null) el.scrollTop = Math.max(0, scrollTargetRef.current - el.clientHeight / 3);
    };
    apply();
    if (typeof ResizeObserver === "undefined") return;
    const observer = new ResizeObserver(apply);
    observer.observe(el);
    if (contentRef.current) observer.observe(contentRef.current);
    const userEvents = ["wheel", "touchstart", "pointerdown", "keydown"] as const;
    const release = () => {
      observer.disconnect();
      for (const type of userEvents) el.removeEventListener(type, release);
    };
    for (const type of userEvents) el.addEventListener(type, release, { passive: true });
    return release;
    // Runs once per date (the component is keyed by date): later block edits
    // and the ticking clock must not yank the scroll.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [date]);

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

  // Same rule as POST /api/blocks/redraw: planned blocks that already started.
  const redrawable = blocks.filter((b) => b.status === "planned" && parseUtc(b.start_utc) < now);
  const canRedraw = date <= londonDateStr(now);

  const redraw = async () => {
    setConfirmRedraw(false);
    try {
      const bundle = await api.redraw(date, new Date().toISOString());
      onBlocksChange(bundle.blocks);
      toast.show(`Closed out ${redrawable.length} past ${redrawable.length === 1 ? "block" : "blocks"}`, {
        kind: "success",
      });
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
    <section
      className="card g-editor flex h-full min-h-0 flex-col overflow-hidden print:h-auto print:overflow-visible"
      aria-label="Schedule"
    >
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
        <div className="flex shrink-0 items-center gap-2 print:hidden">
          <div className="hidden md:block">
            <HourRangeControl
              mode={hours.mode}
              startHour={startHour}
              endHour={endHour}
              error={hours.error}
              onModeChange={hours.setMode}
              onStartChange={hours.applyStart}
              onEndChange={hours.applyEnd}
            />
          </div>
          <button
            type="button"
            className="btn btn-secondary btn-sm"
            onClick={() => setShowTemplates(true)}
            title="Save this day as a template, or apply one"
          >
            <LayoutTemplate className="h-3.5 w-3.5" aria-hidden />
            <span className="sr-only sm:not-sr-only">Templates</span>
          </button>
          {canRedraw && (
            <button
              type="button"
              className="btn btn-secondary btn-sm"
              onClick={() =>
                redrawable.length
                  ? setConfirmRedraw(true)
                  : toast.show("Nothing to close out: no planned blocks have started yet")
              }
              title="Give every planned block that has already started an outcome"
            >
              <CheckCheck className="h-3.5 w-3.5" aria-hidden />
              <span className="sr-only sm:not-sr-only">Redraw from now</span>
            </button>
          )}
          <button
            type="button"
            className="btn btn-primary btn-sm"
            onClick={() => void addBlock()}
            title="Add a block in the next free slot (N)"
          >
            <Plus className="h-3.5 w-3.5" aria-hidden />
            <span className="sr-only sm:not-sr-only">Add block</span>
          </button>
        </div>
      </header>

      <div
        ref={drag.containerRef}
        className={`scroll-thin relative min-h-[400px] flex-1 overflow-y-auto touch-pan-y transition-colors print:min-h-0 print:flex-none print:overflow-visible ${dropActive ? "bg-indigo-50/60" : ""}`}
        data-testid="schedule-grid"
        data-dragging={drag.drag ? "true" : "false"}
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
        <div
          ref={contentRef}
          className="print-zoom relative cursor-cell"
          style={
            {
              height: gridHeight + GRID_TOP_PAD_PX * 2,
              "--print-zoom": String(Math.min(1, PRINT_GRID_MAX_PX / (gridHeight + GRID_TOP_PAD_PX * 2))),
            } as React.CSSProperties
          }
        >
          {offHoursBands(startHour * 60, endHour * 60).map((band) => (
            <div
              key={`off-${band.start}`}
              aria-hidden
              data-testid="off-hours"
              className="g-offhours pointer-events-none absolute left-14 right-0"
              style={{ top: toY(band.start), height: toY(band.end) - toY(band.start) }}
            />
          ))}
          {hourMarks.map((m) => (
            <div key={m} aria-hidden>
              <div className="absolute left-14 right-0 border-t border-zinc-200" style={{ top: toY(m) }} />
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

          {nowMinute != null && nowMinute >= startHour * 60 && nowMinute <= endHour * 60 && (
            <NowLine
              top={toY(nowMinute)}
              gridTop={toY(startHour * 60)}
              label={`${String(Math.floor(nowMinute / 60)).padStart(2, "0")}:${String(nowMinute % 60).padStart(2, "0")}`}
            />
          )}

          {blocks.length === 0 && (
            <div className="pointer-events-none absolute inset-x-14 top-1/3 flex flex-col items-center gap-1 text-center">
              <p className="text-sm font-medium text-zinc-500">Nothing planned yet</p>
              <p className="text-xs text-zinc-400">Click an hour to add a block, or drag to size it.</p>
            </div>
          )}

          {layoutBlocks(blocks).map(({ block, start, end, lane, lanes }) => {
            return (
              <BlockCard
                key={block.id}
                block={block}
                lane={lane}
                lanes={lanes}
                top={toY(start)}
                height={(end - start) * pxPerMin}
                onClick={() => {
                  if (!drag.consumeSuppressedClick()) setSelectedBlock(block);
                }}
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

      <TemplatesDialog
        open={showTemplates}
        onClose={() => setShowTemplates(false)}
        date={date}
        blocks={blocks}
        onApplied={(bundle) => onBlocksChange(bundle.blocks)}
      />

      <Dialog
        open={confirmRedraw}
        onClose={() => setConfirmRedraw(false)}
        title="Close out the day so far?"
        size="sm"
        footer={
          <div className="flex justify-end gap-2">
            <button type="button" className="btn btn-secondary" onClick={() => setConfirmRedraw(false)}>
              Cancel
            </button>
            <button type="button" className="btn btn-primary" onClick={redraw}>
              Close out {redrawable.length}
            </button>
          </div>
        }
      >
        <p className="text-sm leading-relaxed text-zinc-600">
          {redrawable.length} planned {redrawable.length === 1 ? "block has" : "blocks have"} already started.
          Blocks that have ended will be marked <strong className="text-zinc-900">Done</strong> and the one
          running now <strong className="text-zinc-900">Partial</strong>, so the rest of the day starts clean.
        </p>
        <p className="mt-2 text-xs text-zinc-500">An outcome can't be changed once it is recorded.</p>
      </Dialog>
    </section>
  );
}
