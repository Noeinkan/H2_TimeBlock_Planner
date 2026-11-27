import { useCallback, useEffect, useImperativeHandle, useMemo, useRef, useState, type Ref } from "react";
import type { Block, BlockCategory, InboxItem } from "../../types";
import type { ToastAction, ToastKind } from "../toast/toastContext";
import { CATEGORY_COLORS } from "../../types";
import {
  minutesFromMidnightLondon,
  minutesOnDay,
  utcFromLondonMinutes,
  visibleDates,
  londonDateStr,
  londonDateOf,
} from "../../lib/tz";
import { api, ApiError, errorMessage } from "../../api/client";
import { INBOX_DRAG_TYPE, type InboxDragPayload } from "../SidePanel/inboxDrag";
import { BlockCard, GhostBlock } from "./Block";
import { findFreeSlot } from "./freeSlot";
import { blocksOverlap, layoutBlocks } from "./overlap";
import { slotFromClientPoint } from "./linearDrop";
import { dayIndexFromClientX, minutesToY, pxPerMinute, yToMinutes as yToMin } from "./snap";
import { usePointerDrag } from "./usePointerDrag";
import type { ScheduleGridHandle } from "./ScheduleGrid";
import type { LinearIssue } from "../../types";

const DEFAULT_START = 5;
const DEFAULT_END = 23;
const GUTTER = 48;

/** Default length for a click-created block, matching Outlook/Google Calendar. */
const CLICK_BLOCK_MINUTES = 60;

type ViewChoice = "auto" | "day" | "3day" | "week";

interface ScheduleGridProps {
  date: string;
  blocks: Block[];
  onBlocksChange: (blocks: Block[], forDate: string) => void;
  onToast: (msg: string, type?: ToastKind, action?: ToastAction) => void;
  refresh?: () => Promise<void> | void;
  onInboxPromoted?: (itemId: number, block: Block) => void;
  ref?: Ref<ScheduleGridHandle>;
  /** Focus the side panel on another day in the visible range. */
  onSelectDate?: (date: string) => void;
}

function readViewChoice(): ViewChoice {
  try {
    const v = localStorage.getItem("tb_schedule_columns");
    if (v === "day" || v === "3day" || v === "week") return v;
  } catch {
    /* private mode */
  }
  return "auto";
}

function useAutoColumnCount(): number {
  const [count, setCount] = useState(1);
  useEffect(() => {
    const wide = window.matchMedia?.("(min-width: 1280px)");
    const mid = window.matchMedia?.("(min-width: 640px)");
    const apply = () => {
      if (wide?.matches) setCount(7);
      else if (mid?.matches) setCount(3);
      else setCount(1);
    };
    apply();
    wide?.addEventListener("change", apply);
    mid?.addEventListener("change", apply);
    return () => {
      wide?.removeEventListener("change", apply);
      mid?.removeEventListener("change", apply);
    };
  }, []);
  return count;
}

export function MultiDayScheduleGrid({
  date,
  blocks,
  onBlocksChange,
  onToast,
  refresh,
  onInboxPromoted,
  onSelectDate,
  ref,
}: ScheduleGridProps) {
  const [startHour, setStartHour] = useState(() => {
    const v = localStorage.getItem("tb_start_hour");
    const n = v == null ? DEFAULT_START : Number(v);
    return Number.isFinite(n) ? n : DEFAULT_START;
  });
  const [endHour, setEndHour] = useState(() => {
    const v = localStorage.getItem("tb_end_hour");
    const n = v == null ? DEFAULT_END : Number(v);
    return Number.isFinite(n) ? n : DEFAULT_END;
  });
  const [viewChoice, setViewChoice] = useState<ViewChoice>(readViewChoice);
  const autoCount = useAutoColumnCount();
  const columnCount =
    viewChoice === "week" ? 7 : viewChoice === "3day" ? 3 : viewChoice === "day" ? 1 : autoCount;

  const [selected, setSelected] = useState<Block | null>(null);
  const [activeId, setActiveId] = useState<number | null>(null);
  const [editTitle, setEditTitle] = useState("");
  const [editNotes, setEditNotes] = useState("");
  const [editCategory, setEditCategory] = useState<BlockCategory>("shallow");
  const [editStatus, setEditStatus] = useState<Block["status"]>("planned");
  const [editDate, setEditDate] = useState("");
  const [editStart, setEditStart] = useState("");
  const [editEnd, setEditEnd] = useState("");
  const [editError, setEditError] = useState<string | null>(null);
  const [hourError, setHourError] = useState<string | null>(null);
  const [extra, setExtra] = useState<Record<string, Block[]>>({});

  const blocksRef = useRef<Block[]>(blocks);
  blocksRef.current = blocks;
  const extraRef = useRef<Record<string, Block[]>>(extra);
  extraRef.current = extra;
  const dateRef = useRef(date);
  dateRef.current = date;
  const dirtyRef = useRef<Set<string>>(new Set());
  const deletingRef = useRef<Set<number>>(new Set());
  const dialogRef = useRef<HTMLDivElement>(null);
  const openEditRef = useRef<(block: Block) => void>(() => {});
  const columnsRef = useRef<HTMLDivElement>(null);
  const activeIdRef = useRef<number | null>(null);
  activeIdRef.current = activeId;

  // Per-block generation so a slow move cannot overwrite a newer one. Creates
  // are always applied: the server already stored them.
  const updateGen = useRef(new Map<number, number>());
  const genCounter = useRef(0);

  const dates = useMemo(() => visibleDates(date, columnCount), [date, columnCount]);
  const datesRef = useRef(dates);
  datesRef.current = dates;
  const datesKey = dates.join(",");

  const totalMinutes = (endHour - startHour) * 60;
  const rowCount = totalMinutes / 15;
  const gridHeight = rowCount * 16;
  const pxPerMin = pxPerMinute(gridHeight, startHour, endHour);
  const bounds = useMemo(
    () => ({ min: startHour * 60, max: endHour * 60 }),
    [startHour, endHour]
  );

  const yToMinutes = useCallback(
    (y: number) => yToMin(y, startHour, pxPerMin),
    [startHour, pxPerMin]
  );

  const getBlocks = useCallback((d: string): Block[] => {
    if (d === dateRef.current) return blocksRef.current;
    return extraRef.current[d] ?? [];
  }, []);

  const writeDays = useCallback(
    (updates: Record<string, Block[]>) => {
      const anchor = dateRef.current;
      let anchorNext: Block[] | undefined;
      const extras: Record<string, Block[]> = {};
      for (const [d, list] of Object.entries(updates)) {
        if (d === anchor) anchorNext = list;
        else {
          dirtyRef.current.add(d);
          extras[d] = list;
        }
      }
      if (Object.keys(extras).length > 0) {
        extraRef.current = { ...extraRef.current, ...extras };
        setExtra(extraRef.current);
      }
      if (anchorNext) {
        blocksRef.current = anchorNext;
        onBlocksChange(anchorNext, anchor);
      }
    },
    [onBlocksChange]
  );

  const placeUpdated = useCallback(
    (originalId: number, updated: Block, sourceDate: string, targetDate: string) => {
      const source = getBlocks(sourceDate).filter(
        (b) => b.id !== originalId && b.id !== updated.id
      );
      if (sourceDate === targetDate) {
        writeDays({ [targetDate]: [...source, updated] });
        return;
      }
      const dest = getBlocks(targetDate).filter(
        (b) => b.id !== originalId && b.id !== updated.id
      );
      writeDays({
        [sourceDate]: source,
        [targetDate]: [...dest, updated],
      });
    },
    [getBlocks, writeDays]
  );

  const findBlock = useCallback(
    (id: number): { block: Block; day: string } | null => {
      const seen = new Set<string>();
      const scan = (d: string) => {
        if (seen.has(d)) return null;
        seen.add(d);
        const block = getBlocks(d).find((b) => b.id === id);
        return block ? { block, day: d } : null;
      };
      for (const d of datesRef.current) {
        const hit = scan(d);
        if (hit) return hit;
      }
      for (const d of Object.keys(extraRef.current)) {
        const hit = scan(d);
        if (hit) return hit;
      }
      return scan(dateRef.current);
    },
    [getBlocks]
  );

  const applyStartHour = (raw: number) => {
    if (!Number.isFinite(raw) || raw < 0 || raw > 24) {
      setHourError("Start hour must be 0-24");
      return;
    }
    if (raw >= endHour) {
      setHourError("Start hour must be less than End hour");
      return;
    }
    setHourError(null);
    setStartHour(raw);
    localStorage.setItem("tb_start_hour", String(raw));
  };

  const applyEndHour = (raw: number) => {
    if (!Number.isFinite(raw) || raw < 0 || raw > 24) {
      setHourError("End hour must be 0-24");
      return;
    }
    if (raw <= startHour) {
      setHourError("End hour must be greater than Start hour");
      return;
    }
    setHourError(null);
    setEndHour(raw);
    localStorage.setItem("tb_end_hour", String(raw));
  };

  const chooseView = (next: Exclude<ViewChoice, "auto">) => {
    setViewChoice(next);
    try {
      localStorage.setItem("tb_schedule_columns", next);
    } catch {
      /* ignore */
    }
  };

  const dateAt = (index: number) => datesRef.current[index] ?? dateRef.current;

  const persistBlock = async (
    startMin: number,
    endMin: number,
    existing?: Block,
    title = "New block",
    category: BlockCategory = "shallow",
    targetDate?: string,
    linearLink?: { linear_issue_id: string; linear_identifier: string }
  ) => {
    const day = targetDate ?? dateRef.current;
    const start_utc = utcFromLondonMinutes(day, startMin);
    const end_utc = utcFromLondonMinutes(day, endMin);

    try {
      if (existing) {
        const sourceDate = blockDateForEdit(existing);
        const body: Record<string, unknown> = { start_utc, end_utc };
        if (day !== sourceDate) body.date = day;
        const gen = ++genCounter.current;
        updateGen.current.set(existing.id, gen);
        const updated = await api.updateBlock(existing.id, body);
        if (updateGen.current.get(existing.id) !== gen) return null;
        placeUpdated(existing.id, updated, sourceDate, day);
        return updated;
      }
      const created = await api.createBlock({
        date: day,
        start_utc,
        end_utc,
        title,
        category,
        ...(linearLink ?? {}),
      });
      if (!getBlocks(day).some((b) => b.id === created.id)) {
        writeDays({ [day]: [...getBlocks(day), created] });
      }
      return created;
    } catch (e) {
      onToast(errorMessage(e, "Could not save the block"), "error");
      return null;
    }
  };

  const resolveDayIndex = useCallback((clientX: number) => {
    const el = columnsRef.current;
    const list = datesRef.current;
    const fallback = Math.max(0, list.indexOf(dateRef.current));
    if (!el) return fallback;
    const rect = el.getBoundingClientRect();
    return dayIndexFromClientX(clientX, rect.left, rect.width, list.length, fallback);
  }, []);

  const { drag, containerRef, handlePointerDown, handlePointerMove, handlePointerUp, handlePointerCancel, consumeSuppressedClick } =
    usePointerDrag({
      pxPerMin,
      bounds,
      resolveDayIndex,
      contentRef: columnsRef,
      yToMinutes,
      onCreate: (s, e, dayIndex) => {
        void persistBlock(s, e, undefined, "New block", "shallow", dateAt(dayIndex));
      },
      onMove: (id, s, e, dayIndex) => {
        const found = findBlock(id);
        if (!found) return;
        setActiveId(id);
        void persistBlock(s, e, found.block, found.block.title, found.block.category, dateAt(dayIndex));
      },
      onClickAt: (anchorMin, dayIndex) => {
        const startMin = anchorMin;
        const endMin = anchorMin + CLICK_BLOCK_MINUTES;
        void persistBlock(startMin, endMin, undefined, "New block", "shallow", dateAt(dayIndex)).then(
          (created) => {
            if (created) openEditRef.current(created);
          }
        );
      },
      onTooShort: () => onToast("Block too short — drag at least one slot", "error"),
    });

  const slots = useMemo(() => {
    const rows: number[] = [];
    for (let m = startHour * 60; m < endHour * 60; m += 15) rows.push(m);
    return rows;
  }, [startHour, endHour]);

  const openEdit = (block: Block) => {
    setActiveId(block.id);
    setSelected(block);
    setEditTitle(block.title);
    setEditNotes(block.notes || "");
    setEditCategory(block.category);
    setEditStatus(block.status);
    setEditDate(blockDateForEdit(block));
    setEditStart(minutesToTimeInput(minutesFromMidnightLondon(block.start_utc)));
    setEditEnd(minutesToTimeInput(minutesOnDay(block.end_utc, blockDateForEdit(block))));
    setEditError(null);
  };

  const promote = async (item: InboxDragPayload, start: number, end: number) => {
    try {
      const block = await api.promoteInbox(item.id, {
        start_utc: utcFromLondonMinutes(date, start),
        end_utc: utcFromLondonMinutes(date, end),
        title: item.text,
        category: "shallow",
      });
      writeDays({ [date]: [...getBlocks(date).filter((b) => b.id !== block.id), block] });
      onInboxPromoted?.(item.id, block);
      return block;
    } catch (e) {
      onToast(e instanceof Error ? e.message : "Could not schedule inbox item", "error");
      return null;
    }
  };

  const createLinearBlock = (issue: LinearIssue, start: number, end: number, day: string) =>
    persistBlock(start, end, undefined, issue.title.trim().slice(0, 200) || issue.identifier, "deep", day, {
      linear_issue_id: issue.id,
      linear_identifier: issue.identifier,
    });

  const nextFreeSlot = () => {
    const now = new Date();
    const from = date === londonDateStr(now) ? minutesFromMidnightLondon(now.toISOString()) : 9 * 60;
    const slot = findFreeSlot(getBlocks(date), from);
    if (!slot) onToast("No free slot left in this day", "error");
    return slot;
  };

  useImperativeHandle(ref, () => ({
    addBlock: async () => {
      const slot = nextFreeSlot();
      if (!slot) return;
      const block = await persistBlock(slot.start, slot.end);
      if (block) openEdit(block);
    },
    scheduleInboxItem: async (item: InboxItem) => {
      const slot = nextFreeSlot();
      if (!slot) return;
      const block = await promote(item, slot.start, slot.end);
      if (block) openEdit(block);
    },
    scheduleLinearIssue: async (issue) => {
      const slot = nextFreeSlot();
      if (!slot) return;
      const block = await createLinearBlock(issue, slot.start, slot.end, date);
      if (block && dateRef.current === date) openEdit(block);
    },
  }));
  openEditRef.current = openEdit;

  const closeEdit = () => {
    const id = selected?.id;
    if (id != null) {
      const el = document.querySelector(`[data-testid="block-${id}"]`);
      if (el instanceof HTMLElement) {
        try {
          el.focus({ preventScroll: true });
        } catch {
          el.focus();
        }
      }
    }
    setSelected(null);
    setEditError(null);
  };

  const deleteWithUndo = async (block: Block) => {
    if (deletingRef.current.has(block.id)) return;
    deletingRef.current.add(block.id);
    const snapshot: Block = { ...block };
    const sourceDate = blockDateForEdit(block);
    const previous = getBlocks(sourceDate);
    writeDays({ [sourceDate]: previous.filter((b) => b.id !== block.id) });
    if (activeIdRef.current === block.id) setActiveId(null);
    if (selected?.id === block.id) closeEdit();
    try {
      await api.deleteBlock(block.id);
    } catch (e) {
      writeDays({ [sourceDate]: previous });
      if (e instanceof ApiError) onToast(e.message, "error");
      else onToast("Could not delete block", "error");
      return;
    } finally {
      deletingRef.current.delete(block.id);
    }
    onToast(`Deleted "${snapshot.title || "Untitled"}"`, "info", {
      label: "Undo",
      onClick: () => undoDelete(snapshot, sourceDate),
    });
  };

  const undoDelete = async (snapshot: Block, sourceDate: string) => {
    try {
      const created = await api.createBlock({
        date: sourceDate,
        start_utc: snapshot.start_utc,
        end_utc: snapshot.end_utc,
        title: snapshot.title,
        category: snapshot.category,
        notes: snapshot.notes,
        linear_issue_id: snapshot.linear_issue_id || "",
        linear_identifier: snapshot.linear_identifier || "",
      });
      let restored = created;
      if (snapshot.status !== "planned") {
        restored = await api.updateBlock(created.id, { status: snapshot.status });
      }
      const base = getBlocks(sourceDate).filter((b) => b.id !== snapshot.id && b.id !== restored.id);
      writeDays({ [sourceDate]: [...base, restored] });
      setActiveId(restored.id);
      onToast("Block restored", "info");
    } catch (e) {
      if (e instanceof ApiError) onToast(e.message, "error");
      else onToast("Could not undo delete", "error");
    }
  };

  const deleteRef = useRef(deleteWithUndo);
  deleteRef.current = deleteWithUndo;
  const findBlockRef = useRef(findBlock);
  findBlockRef.current = findBlock;

  useEffect(() => {
    dirtyRef.current = new Set();
    extraRef.current = {};
    setExtra({});
  }, [date]);

  useEffect(() => {
    const others = dates.filter((d) => d !== date);
    if (others.length === 0 || typeof api.getDay !== "function") return;
    let cancelled = false;
    (async () => {
      const entries = await Promise.all(
        others.map(async (d) => {
          try {
            const bundle = await api.getDay(d);
            return [d, bundle.blocks] as const;
          } catch {
            return [d, [] as Block[]] as const;
          }
        })
      );
      if (cancelled) return;
      setExtra((prev) => {
        const next = { ...prev };
        let changed = false;
        for (const [d, list] of entries) {
          if (dirtyRef.current.has(d)) continue;
          next[d] = list;
          changed = true;
        }
        if (!changed) return prev;
        extraRef.current = next;
        return next;
      });
    })();
    return () => {
      cancelled = true;
    };
  }, [date, datesKey, dates]);

  const placeLinearRef = useRef<(issue: LinearIssue, clientX: number, clientY: number) => Promise<void>>(
    async () => {}
  );
  placeLinearRef.current = async (issue, clientX, clientY) => {
    const cols = columnsRef.current;
    if (!cols) return;
    const rect = cols.getBoundingClientRect();
    const slot = slotFromClientPoint({
      clientX,
      clientY,
      left: rect.left,
      top: rect.top,
      width: rect.width,
      height: rect.height,
      dates: datesRef.current,
      startHour,
      endHour,
      pxPerMin,
    });
    if (!slot) {
      onToast("Drop the issue on the schedule", "info");
      return;
    }
    const block = await createLinearBlock(issue, slot.startMin, slot.startMin + 60, slot.date);
    if (block) onToast(`${issue.identifier} scheduled`, "success");
  };

  useEffect(() => {
    const onDrop = (event: Event) => {
      const detail = (event as CustomEvent).detail as {
        issue?: LinearIssue;
        clientX?: number;
        clientY?: number;
      };
      if (!detail?.issue || detail.clientX == null || detail.clientY == null) return;
      void placeLinearRef.current(detail.issue, detail.clientX, detail.clientY);
    };
    window.addEventListener("tb-linear-drop", onDrop);
    return () => window.removeEventListener("tb-linear-drop", onDrop);
  }, []);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Delete" && e.key !== "Backspace") return;
      if (e.metaKey || e.ctrlKey || e.altKey) return;
      const target = e.target instanceof Element ? e.target : null;
      if (!target?.closest) return;
      if (target.closest("input, textarea, select, [contenteditable='true']")) return;
      const grid = containerRef.current;
      const inGrid = grid?.contains(target) ?? false;
      const inModal = Boolean(target.closest("[data-testid='edit-modal']"));
      const onPage = target === document.body || target === document.documentElement;
      // Side-panel buttons and links keep their own keys. A selected block
      // still deletes when focus is on the block, the editor, or the page.
      if (!inGrid && !inModal && !onPage) return;
      const id = activeIdRef.current;
      if (id == null) return;
      const found = findBlockRef.current(id);
      if (!found) return;
      e.preventDefault();
      void deleteRef.current(found.block);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [containerRef]);

  useEffect(() => {
    if (!selected) return;
    const node = dialogRef.current;
    if (!node) return;
    try {
      node.focus({ preventScroll: true });
    } catch {
      node.focus();
    }
  }, [selected]);

  const saveEdit = async () => {
    if (!selected) return;
    const startMin = timeInputToMinutes(editStart);
    const endMin = timeInputToMinutes(editEnd);
    if (
      startMin == null ||
      endMin == null ||
      !Number.isFinite(startMin) ||
      !Number.isFinite(endMin)
    ) {
      setEditError("Start and end times are required");
      return;
    }
    if (endMin <= startMin) {
      setEditError("End time must be after start time");
      return;
    }
    if (!editDate) {
      setEditError("Date is required");
      return;
    }
    setEditError(null);

    const start_utc = utcFromLondonMinutes(editDate, startMin);
    const end_utc = utcFromLondonMinutes(editDate, endMin);

    const body: Record<string, unknown> = {
      title: editTitle,
      category: editCategory,
      status: editStatus,
      notes: editNotes,
      start_utc,
      end_utc,
    };
    const sourceDate = blockDateForEdit(selected);
    const dateChanged = editDate !== sourceDate;
    if (dateChanged) body.date = editDate;

    try {
      const updated = await api.updateBlock(selected.id, body);
      placeUpdated(selected.id, updated, sourceDate, editDate);
      if (dateChanged && refresh) await refresh();
      closeEdit();
    } catch (e) {
      setEditError(errorMessage(e, "Could not save block"));
    }
  };

  const redraw = async () => {
    try {
      const bundle = await api.redraw(date, new Date().toISOString());
      onBlocksChange(bundle.blocks, date);
      onToast("Plan redrawn from now", "info");
    } catch (e) {
      if (e instanceof ApiError) onToast(e.message, "error");
    }
  };

  const editStartMin = timeInputToMinutes(editStart);
  const editEndMin = timeInputToMinutes(editEnd);
  const blocksOn = (d: string): Block[] => (d === date ? blocks : (extra[d] ?? []));
  const editDurationMin =
    selected && editStartMin != null && editEndMin != null ? editEndMin - editStartMin : null;

  const editTimesValid = editDurationMin != null && editDurationMin > 0 && editDate.length > 0;
  const editConflict = selected && editTimesValid && editStartMin != null && editEndMin != null
    ? blocksOverlap(blocksOn(editDate), editStartMin, editEndMin, selected.id, editDate)
    : null;

  const activeChoice: Exclude<ViewChoice, "auto"> =
    viewChoice === "auto"
      ? columnCount >= 7
        ? "week"
        : columnCount === 3
          ? "3day"
          : "day"
      : viewChoice;

  const today = londonDateStr();
  const dragBlock = drag?.blockId != null ? findBlock(drag.blockId)?.block : undefined;

  return (
    <div className="card flex min-h-0 min-w-0 flex-1 flex-col p-3 print:overflow-visible">
      <div className="flex items-center justify-between mb-2 gap-2 flex-wrap">
        <h2 className="font-serif text-lg">Schedule</h2>
        <div className="flex gap-2 text-sm items-center flex-wrap">
          <div className="flex rounded-lg border border-stone-300 overflow-hidden" role="group" aria-label="Visible days">
            {(
              [
                ["day", "Day"],
                ["3day", "3 days"],
                ["week", "Week"],
              ] as const
            ).map(([id, label]) => (
              <button
                key={id}
                type="button"
                data-testid={`view-${id}`}
                aria-pressed={activeChoice === id}
                className={`min-h-10 px-3 py-1 ${
                  activeChoice === id ? "bg-stone-800 text-white" : "bg-white hover:bg-stone-50"
                } ${id !== "day" ? "border-l border-stone-300" : ""}`}
                onClick={() => chooseView(id)}
              >
                {label}
              </button>
            ))}
          </div>
          <button
            type="button"
            className="min-h-10 px-2 py-1 border rounded hover:bg-stone-100"
            onClick={redraw}
          >
            Redraw from now
          </button>
          <label className="flex items-center gap-1">
            From
            <input
              type="number"
              min={0}
              max={24}
              value={startHour}
              className="w-14 min-h-10 border rounded px-1"
              onChange={(e) => applyStartHour(Number(e.target.value))}
              onBlur={(e) => {
                const n = Number(e.target.value);
                if (!Number.isFinite(n) || n < 0 || n > 24 || n >= endHour) {
                  applyStartHour(startHour);
                }
              }}
              aria-invalid={hourError != null}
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
              className="w-14 min-h-10 border rounded px-1"
              onChange={(e) => applyEndHour(Number(e.target.value))}
              onBlur={(e) => {
                const n = Number(e.target.value);
                if (!Number.isFinite(n) || n < 0 || n > 24 || n <= startHour) {
                  applyEndHour(endHour);
                }
              }}
              aria-invalid={hourError != null}
              aria-describedby="hour-error"
            />
          </label>
        </div>
      </div>
      {hourError && (
        <p id="hour-error" className="text-xs text-red-600 mb-1" role="alert">
          {hourError}
        </p>
      )}

      <div
        ref={containerRef}
        className={`relative flex-1 min-w-0 overflow-y-auto overflow-x-hidden border border-stone-300 bg-white rounded-lg overscroll-y-contain ${
          drag ? "touch-none cursor-grabbing" : "touch-pan-y"
        }`}
        style={{ minHeight: 400 }}
        data-testid="schedule-grid"
        data-dragging={drag ? "true" : "false"}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerUp}
        onPointerCancel={handlePointerCancel}
        onContextMenu={(e) => e.preventDefault()}
        onDragOver={(e) => {
          if (!e.dataTransfer.types.includes(INBOX_DRAG_TYPE)) return;
          e.preventDefault();
          e.dataTransfer.dropEffect = "copy";
        }}
        onDrop={async (e) => {
          const raw = e.dataTransfer.getData(INBOX_DRAG_TYPE);
          const rect = columnsRef.current?.getBoundingClientRect();
          if (!raw || !rect) return;
          e.preventDefault();
          const slot = slotFromClientPoint({
            clientX: e.clientX, clientY: e.clientY, left: rect.left, top: rect.top,
            width: rect.width, height: rect.height, dates, startHour, endHour, pxPerMin,
          });
          if (!slot || slot.date !== date) {
            onToast("Drop the inbox item on the selected day", "info");
            return;
          }
          try {
            const item = JSON.parse(raw) as InboxDragPayload;
            await promote(item, slot.startMin, slot.startMin + CLICK_BLOCK_MINUTES);
          } catch {
            onToast("Could not read the dropped inbox item", "error");
          }
        }}
        onPointerDown={(e) => {
          if ((e.target as HTMLElement).closest("[data-block], [data-day-header]")) return;
          handlePointerDown(e, "create");
        }}
      >
        <div
          className="sticky top-0 z-40 flex bg-white/95 backdrop-blur border-b border-stone-200"
          style={{ paddingLeft: GUTTER }}
          data-day-header=""
        >
          {dates.map((d) => {
            const heading = formatDayHeading(d);
            const isAnchor = d === date;
            const isToday = d === today;
            return (
              <button
                key={d}
                type="button"
                data-testid="day-header"
                data-date={d}
                aria-pressed={isAnchor}
                className={`flex-1 min-w-0 min-h-10 px-0.5 py-1 text-center border-l border-stone-200 ${
                  isAnchor ? "bg-stone-800 text-white" : "hover:bg-stone-50"
                }`}
                onClick={() => onSelectDate?.(d)}
              >
                <span className="block text-[10px] uppercase tracking-wide leading-tight truncate">
                  {heading.dow}
                  {isToday ? " · today" : ""}
                </span>
                <span className="block text-sm font-semibold leading-tight">{heading.num}</span>
              </button>
            );
          })}
        </div>

        <div className="relative" style={{ height: gridHeight }}>
          {slots.map((m) => (
            <div
              key={m}
              className={`absolute right-0 border-t pointer-events-none ${
                m % 60 === 0 ? "border-stone-300" : "border-stone-100"
              }`}
              style={{ left: GUTTER, top: minutesToY(m, startHour, pxPerMin), height: 16 }}
            />
          ))}
          {slots
            .filter((m) => m % 60 === 0)
            .map((m) => (
              <span
                key={`label-${m}`}
                className="absolute left-0 w-12 text-[10px] text-stone-500 pl-1 pointer-events-none"
                style={{ top: minutesToY(m, startHour, pxPerMin) - 6 }}
              >
                {String(Math.floor(m / 60)).padStart(2, "0")}:00
              </span>
            ))}

          <div
            ref={columnsRef}
            data-testid="day-columns"
            className="absolute top-0 right-0 bottom-0 flex"
            style={{ left: GUTTER }}
          >
            {dates.map((d, index) => {
              const highlight = drag != null && drag.dayIndex === index;
              return (
                <div
                  key={d}
                  data-testid="day-column"
                  data-date={d}
                  className={`relative flex-1 min-w-0 border-l border-stone-200 ${
                    d === date ? "bg-amber-50/40" : ""
                  } ${highlight ? "bg-stone-100/80" : ""}`}
                >
                  {layoutBlocks(blocksOn(d), d).map(({ block, start: startMin, end: endMin, lane, lanes }) => {
                    const top = minutesToY(startMin, startHour, pxPerMin);
                    const height = (endMin - startMin) * pxPerMin;
                    return (
                      <BlockCard
                        key={block.id}
                        block={block}
                        lane={lane}
                        lanes={lanes}
                        top={top}
                        height={height}
                        inColumn
                        selected={activeId === block.id}
                        dimmed={drag?.blockId === block.id}
                        onClick={() => {
                          if (consumeSuppressedClick()) return;
                          openEdit(block);
                        }}
                        onDelete={() => {
                          if (consumeSuppressedClick()) return;
                          void deleteWithUndo(block);
                        }}
                        onPointerDownBody={(e) => {
                          e.stopPropagation();
                          handlePointerDown(e, "move", block.id, startMin, endMin, index);
                        }}
                        onPointerDownTop={(e) => {
                          e.stopPropagation();
                          handlePointerDown(e, "resize-top", block.id, startMin, endMin, index);
                        }}
                        onPointerDownBottom={(e) => {
                          e.stopPropagation();
                          handlePointerDown(e, "resize-bottom", block.id, startMin, endMin, index);
                        }}
                      />
                    );
                  })}
                  {drag && drag.dayIndex === index && (
                    <GhostBlock
                      inColumn
                      top={minutesToY(
                        Math.min(drag.startMinutes, drag.endMinutes),
                        startHour,
                        pxPerMin
                      )}
                      height={Math.abs(drag.endMinutes - drag.startMinutes) * pxPerMin}
                      category={dragBlock?.category ?? "shallow"}
                      label={drag.mode === "create" ? "New block" : dragBlock?.title || "Untitled"}
                      time={`${formatMinutes(Math.min(drag.startMinutes, drag.endMinutes))} – ${formatMinutes(
                        Math.max(drag.startMinutes, drag.endMinutes)
                      )}`}
                    />
                  )}
                </div>
              );
            })}
          </div>
        </div>
      </div>

      {selected && (
        <div
          className="fixed inset-0 bg-black/40 flex items-center justify-center z-50 p-4"
          data-testid="edit-modal"
          role="presentation"
        >
          <div
            ref={dialogRef}
            tabIndex={-1}
            className="bg-white rounded-lg p-4 sm:p-6 w-full max-w-2xl shadow-xl max-h-[90vh] overflow-y-auto outline-none"
            role="dialog"
            aria-modal="true"
            aria-labelledby="edit-block-title"
          >
            <div className="flex items-center justify-between mb-4 gap-2">
              <h3 id="edit-block-title" className="font-serif text-xl">
                Edit block
              </h3>
              <button
                type="button"
                aria-label="Close"
                className="min-w-10 min-h-10 text-stone-500 hover:text-stone-800 text-xl leading-none"
                onClick={closeEdit}
              >
                ×
              </button>
            </div>

            <div className="space-y-3">
              <label className="block text-sm">
                <span className="text-stone-700">Title</span>
                <input
                  className="w-full border rounded px-2 py-2 mt-1 min-h-10"
                  value={editTitle}
                  onChange={(e) => setEditTitle(e.target.value)}
                  placeholder="Untitled block"
                  data-testid="edit-title"
                />
              </label>
              {selected.linear_identifier && (
                <p className="text-sm text-stone-600">
                  Linked to{" "}
                  <a
                    className="underline"
                    href={`https://linear.app/issue/${selected.linear_identifier}`}
                    target="_blank"
                    rel="noreferrer"
                  >
                    {selected.linear_identifier}
                  </a>
                </p>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <label className="block text-sm">
                  <span className="text-stone-700">Date</span>
                  <input
                    type="date"
                    className="w-full border rounded px-2 py-2 mt-1 min-h-10"
                    value={editDate}
                    onChange={(e) => setEditDate(e.target.value)}
                    data-testid="edit-date"
                  />
                </label>
                <label className="block text-sm">
                  <span className="text-stone-700">Start</span>
                  <input
                    type="time"
                    step={60}
                    className="w-full border rounded px-2 py-2 mt-1 min-h-10"
                    value={editStart}
                    onChange={(e) => setEditStart(e.target.value)}
                    data-testid="edit-start"
                  />
                </label>
                <label className="block text-sm">
                  <span className="text-stone-700">End</span>
                  <input
                    type="time"
                    step={60}
                    className="w-full border rounded px-2 py-2 mt-1 min-h-10"
                    value={editEnd}
                    onChange={(e) => setEditEnd(e.target.value)}
                    data-testid="edit-end"
                  />
                </label>
              </div>

              <div className="text-xs text-stone-600" data-testid="edit-duration">
                Duration:{" "}
                {editDurationMin != null && editDurationMin > 0
                  ? `${Math.floor(editDurationMin / 60)}h ${
                      editDurationMin % 60 === 0 ? "" : `${editDurationMin % 60}m`
                    }`.trim()
                  : "—"}
              </div>

              {editConflict && (
                <p className="rounded-lg bg-amber-50 px-3 py-2 text-sm text-amber-900" role="status">
                  Overlaps with “{editConflict.title || "Untitled"}”
                </p>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <label className="block text-sm">
                  <span className="text-stone-700">Category</span>
                  <select
                    className="w-full border rounded px-2 py-2 mt-1 min-h-10"
                    value={editCategory}
                    onChange={(e) => setEditCategory(e.target.value as BlockCategory)}
                    data-testid="edit-category"
                  >
                    {(["deep", "shallow", "break", "meeting", "buffer"] as const).map((c) => (
                      <option key={c} value={c}>
                        {c}
                      </option>
                    ))}
                  </select>
                  <span
                    aria-hidden
                    className={`inline-block w-3 h-3 rounded-sm mt-1 ${CATEGORY_COLORS[editCategory]}`}
                  />
                </label>
                <label className="block text-sm">
                  <span className="text-stone-700">Status</span>
                  <select
                    className="w-full border rounded px-2 py-2 mt-1 min-h-10"
                    value={editStatus}
                    onChange={(e) => setEditStatus(e.target.value as Block["status"])}
                    data-testid="edit-status"
                  >
                    {(
                      ["planned", "in_progress", "done", "partial", "skipped"] as const
                    ).map((s) => (
                      <option key={s} value={s}>
                        {s}
                      </option>
                    ))}
                  </select>
                </label>
              </div>

              <label className="block text-sm">
                <span className="text-stone-700">Notes</span>
                <textarea
                  rows={4}
                  className="w-full border rounded px-2 py-2 mt-1"
                  value={editNotes}
                  onChange={(e) => setEditNotes(e.target.value)}
                  placeholder="Anything you want to remember about this block…"
                  data-testid="edit-notes"
                />
              </label>

              {editError && (
                <p className="text-sm text-red-600" role="alert" data-testid="edit-error">
                  {editError}
                </p>
              )}
            </div>

            <div className="mt-6 flex flex-wrap items-center justify-between gap-2">
              <button
                type="button"
                className="min-h-10 px-3 py-2 text-sm text-red-700 border border-red-300 rounded hover:bg-red-50"
                onClick={() => void deleteWithUndo(selected)}
                data-testid="edit-delete"
              >
                Delete
              </button>
              <div className="flex gap-2">
                <button type="button" className="min-h-10 px-3 py-2 border rounded" onClick={closeEdit}>
                  Cancel
                </button>
                <button
                  type="button"
                  className="min-h-10 px-3 py-2 bg-stone-800 text-white rounded disabled:opacity-50"
                  onClick={saveEdit}
                  disabled={!editTimesValid}
                  data-testid="edit-save"
                >
                  Save
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

function minutesToTimeInput(min: number): string {
  const h = Math.floor(min / 60);
  const m = min % 60;
  return `${String(h).padStart(2, "0")}:${String(m).padStart(2, "0")}`;
}

function formatMinutes(min: number): string {
  const rounded = Math.round(min);
  const m = ((rounded % 60) + 60) % 60;
  const h = Math.floor(rounded / 60);
  const hh = ((h % 24) + 24) % 24;
  return `${String(hh).padStart(2, "0")}:${String(m).padStart(2, "0")}`;
}

function timeInputToMinutes(value: string): number | null {
  const match = /^(\d{1,2}):(\d{2})$/.exec(value);
  if (!match) return null;
  const h = Number(match[1]);
  const m = Number(match[2]);
  if (!Number.isFinite(h) || !Number.isFinite(m)) return null;
  if (h < 0 || h > 24 || m < 0 || m >= 60) return null;
  return h * 60 + m;
}

function blockDateForEdit(block: Block): string {
  return londonDateOf(block.start_utc);
}

function formatDayHeading(dateStr: string): { dow: string; num: string } {
  const [y, m, d] = dateStr.split("-").map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d));
  const dow = new Intl.DateTimeFormat("en-GB", {
    weekday: "short",
    timeZone: "UTC",
  }).format(dt);
  return { dow, num: String(d) };
}
