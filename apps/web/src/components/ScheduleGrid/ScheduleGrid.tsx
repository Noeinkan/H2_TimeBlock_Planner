import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { Block, BlockCategory } from "../../types";
import { CATEGORY_COLORS } from "../../types";
import { londonDateStr, minutesOnDay, utcFromLondonMinutes } from "../../lib/tz";
import { api, ApiError } from "../../api/client";
import { BlockCard, GhostBlock } from "./Block";
import { blocksOverlap } from "./overlap";
import { minutesToY, pxPerMinute, yToMinutes as yToMin } from "./snap";
import { usePointerDrag } from "./usePointerDrag";

const DEFAULT_START = 5;
const DEFAULT_END = 23;

/** Default length for a click-created block, matching Outlook/Google Calendar. */
const CLICK_BLOCK_MINUTES = 60;

interface ScheduleGridProps {
  date: string;
  blocks: Block[];
  /** `forDate` is the day this mutation belongs to. The parent must ignore it when the visible day has changed. */
  onBlocksChange: (blocks: Block[], forDate: string) => void;
  onToast: (msg: string, type?: "error" | "info") => void;
  promoteInboxId?: number | null;
  onPromoteDone?: () => void;
  refresh?: () => Promise<void> | void;
}

export function ScheduleGrid({
  date,
  blocks,
  onBlocksChange,
  onToast,
  promoteInboxId,
  onPromoteDone,
  refresh,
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
  const [selected, setSelected] = useState<Block | null>(null);
  const [editTitle, setEditTitle] = useState("");
  const [editNotes, setEditNotes] = useState("");
  const [editCategory, setEditCategory] = useState<BlockCategory>("shallow");
  const [editStatus, setEditStatus] = useState<Block["status"]>("planned");
  const [editDate, setEditDate] = useState("");
  const [editStart, setEditStart] = useState("");
  const [editEnd, setEditEnd] = useState("");
  const [editError, setEditError] = useState<string | null>(null);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [hourError, setHourError] = useState<string | null>(null);
  const [undo, setUndo] = useState<Block | null>(null);

  // Snapshot of `blocks` taken at the start of each persistBlock call so that
  // concurrent mutations append to a consistent base list. Without this the
  // closure captures whichever value of `blocks` was current when this render
  // ran, and two simultaneous creates can both append to a stale list and
  // clobber each other.
  const blocksRef = useRef<Block[]>(blocks);
  blocksRef.current = blocks;

  // Per-block generation so a slow move cannot overwrite a newer one. Creates
  // are not dropped: the server already stored them, and ignoring the response
  // hid the block until the next reload.
  const updateGen = useRef(new Map<number, number>());
  const genCounter = useRef(0);

  const totalMinutes = (endHour - startHour) * 60;
  const rowCount = totalMinutes / 15;
  const gridHeight = rowCount * 16;
  const pxPerMin = pxPerMinute(gridHeight, startHour, endHour);

  const yToMinutes = useCallback(
    (y: number) => yToMin(y, startHour, pxPerMin),
    [startHour, pxPerMin]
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

  const persistBlock = async (
    startMin: number,
    endMin: number,
    existing?: Block,
    title = "New block",
    category: BlockCategory = "shallow"
  ) => {
    const snapshot = blocksRef.current;
    const conflict = blocksOverlap(snapshot, startMin, endMin, existing?.id, date);
    if (conflict) {
      onToast(`Overlaps with "${conflict.title || "Untitled"}"`, "error");
      return null;
    }
    const start_utc = utcFromLondonMinutes(date, startMin);
    const end_utc = utcFromLondonMinutes(date, endMin);
    const requestDate = date;
    const inboxId = promoteInboxId;

    try {
      if (inboxId) {
        const block = await api.promoteInbox(inboxId, {
          start_utc,
          end_utc,
          title,
          category,
        });
        if (!blocksRef.current.some((b) => b.id === block.id)) {
          onBlocksChange([...blocksRef.current, block], requestDate);
        }
        onPromoteDone?.();
        return block;
      }
      if (existing) {
        const gen = ++genCounter.current;
        updateGen.current.set(existing.id, gen);
        const updated = await api.updateBlock(existing.id, { start_utc, end_utc });
        if (updateGen.current.get(existing.id) !== gen) return null;
        onBlocksChange(
          blocksRef.current.map((b) => (b.id === updated.id ? updated : b)),
          requestDate
        );
        return updated;
      }
      const created = await api.createBlock({
        date: requestDate,
        start_utc,
        end_utc,
        title,
        category,
      });
      if (!blocksRef.current.some((b) => b.id === created.id)) {
        onBlocksChange([...blocksRef.current, created], requestDate);
      }
      return created;
    } catch (e) {
      if (e instanceof ApiError && e.status === 409) {
        onToast(e.message || "That slot is already booked", "error");
        if (refresh) {
          await refresh();
        }
      } else if (e instanceof ApiError) {
        onToast(e.message, "error");
      }
      return null;
    }
  };

  const {
    drag,
    containerRef,
    suppressClickRef,
    handlePointerDown,
    handlePointerMove,
    handlePointerUp,
    handlePointerCancel,
  } = usePointerDrag({
      pxPerMin,
      yToMinutes,
      onCreate: (s, e) => persistBlock(s, e),
      onMove: (id, s, e) => {
        const block = blocksRef.current.find((b) => b.id === id);
        if (block) persistBlock(s, e, block, block.title, block.category);
      },
      onClickAt: (anchorMin) => {
        // Click in an empty area: create a default-length block anchored at the
        // clicked slot and immediately open the edit modal so the user can
        // set the title, notes and other details — Outlook/Google behavior.
        let startMin = anchorMin;
        let endMin = anchorMin + CLICK_BLOCK_MINUTES;
        if (endMin > 24 * 60) {
          endMin = 24 * 60;
          startMin = endMin - CLICK_BLOCK_MINUTES;
        }
        persistBlock(startMin, endMin).then((created) => {
          if (created) openEdit(created);
        });
      },
      onTooShort: () => onToast("Block too short — drag at least one slot", "error"),
    });

  const slots = useMemo(() => {
    const rows: number[] = [];
    for (let m = startHour * 60; m < endHour * 60; m += 15) rows.push(m);
    return rows;
  }, [startHour, endHour]);

  const openEdit = (block: Block) => {
    setSelected(block);
    setEditTitle(block.title);
    setEditNotes(block.notes || "");
    setEditCategory(block.category);
    setEditStatus(block.status);
    setEditDate(blockDateForEdit(block));
    setEditStart(minutesToTimeInput(minutesOnDay(block.start_utc, date)));
    setEditEnd(minutesToTimeInput(minutesOnDay(block.end_utc, date)));
    setEditError(null);
    setConfirmDelete(false);
  };

  const closeEdit = () => {
    setSelected(null);
    setConfirmDelete(false);
    setEditError(null);
  };

  const deleteBlock = async (block: Block) => {
    try {
      await api.deleteBlock(block.id);
      onBlocksChange(
        blocksRef.current.filter((b) => b.id !== block.id),
        date
      );
      setUndo(block);
      if (selected?.id === block.id) closeEdit();
      onToast("Block deleted — use Undo to restore", "info");
    } catch (e) {
      if (e instanceof ApiError) onToast(e.message, "error");
    }
  };

  const undoDelete = useCallback(async () => {
    const block = undo;
    if (!block) return;
    setUndo(null);
    try {
      const created = await api.createBlock({
        date,
        start_utc: block.start_utc,
        end_utc: block.end_utc,
        title: block.title,
        category: block.category,
        notes: block.notes,
      });
      let restored = created;
      if (block.status !== "planned") {
        try {
          restored = await api.updateBlock(created.id, { status: block.status });
        } catch (e) {
          if (!blocksRef.current.some((b) => b.id === created.id)) {
            onBlocksChange([...blocksRef.current, created], date);
          }
          if (e instanceof ApiError) onToast(e.message, "error");
          else onToast("Block restored, but its status could not be set", "error");
          return;
        }
      }
      if (!blocksRef.current.some((b) => b.id === restored.id)) {
        onBlocksChange([...blocksRef.current, restored], date);
      }
      onToast("Block restored", "info");
    } catch (e) {
      setUndo(block);
      if (e instanceof ApiError) onToast(e.message, "error");
      else onToast("Could not restore block", "error");
    }
  }, [undo, date, onBlocksChange, onToast]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      const typing =
        !!target &&
        (target.tagName === "INPUT" ||
          target.tagName === "TEXTAREA" ||
          target.tagName === "SELECT" ||
          target.isContentEditable);
      if (e.key === "Escape" && selected) {
        e.preventDefault();
        if (confirmDelete) setConfirmDelete(false);
        else closeEdit();
        return;
      }
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "z" && !e.shiftKey) {
        if (typing || !undo) return;
        e.preventDefault();
        void undoDelete();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [selected, confirmDelete, undo, undoDelete]);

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

    const dateChanged = editDate !== blockDateForEdit(selected);
    // Blocks in state are the day on screen. Comparing them to a different
    // day's clock times rejects moves the server would allow.
    if (!dateChanged) {
      const conflict = blocksOverlap(
        blocksRef.current,
        startMin,
        endMin,
        selected.id,
        date
      );
      if (conflict) {
        setEditError(`Overlaps with "${conflict.title || "Untitled"}"`);
        return;
      }
    }

    const body: Record<string, unknown> = {
      title: editTitle,
      category: editCategory,
      status: editStatus,
      notes: editNotes,
      start_utc,
      end_utc,
    };
    if (dateChanged) {
      body.date = editDate;
    }

    try {
      const updated = await api.updateBlock(selected.id, body);
      // If the date changed, the block effectively lives on a different day
      // locally; the parent app handles cross-day deletion via refresh on
      // the original date. Easiest: ask the parent to refresh.
      if (dateChanged && refresh) {
        await refresh();
      } else {
        onBlocksChange(
          blocksRef.current.map((b) => (b.id === updated.id ? updated : b)),
          date
        );
      }
      closeEdit();
    } catch (e) {
      if (e instanceof ApiError && e.status === 409) {
        setEditError(e.message || "That slot is already booked");
      } else if (e instanceof ApiError) {
        setEditError(e.message);
      } else {
        setEditError("Could not save block");
      }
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

  const editDurationMin =
    selected && timeInputToMinutes(editStart) != null && timeInputToMinutes(editEnd) != null
      ? (timeInputToMinutes(editEnd) as number) -
        (timeInputToMinutes(editStart) as number)
      : null;

  const editTimesValid =
    editDurationMin != null && editDurationMin > 0 && editDate.length > 0;

  return (
    <div className="flex flex-col h-full">
      <div className="flex items-center justify-between mb-2 gap-2 flex-wrap">
        <h2 className="font-serif text-lg">Schedule</h2>
        <div className="flex gap-2 text-sm items-start">
          <button
            type="button"
            className="px-2 py-1 border rounded hover:bg-stone-100"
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
              className="w-12 border rounded px-1"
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
              className="w-12 border rounded px-1"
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

      {undo && (
        <div className="mb-2 flex items-center justify-between gap-2 rounded border border-stone-300 bg-stone-50 px-2 py-1 text-sm">
          <span className="truncate">Deleted “{undo.title || "Untitled"}”</span>
          <button
            type="button"
            className="shrink-0 min-h-11 px-3 border rounded bg-white hover:bg-stone-100"
            onClick={() => void undoDelete()}
            data-testid="undo-delete"
          >
            Undo
          </button>
        </div>
      )}

      <div
        ref={containerRef}
        className="relative flex-1 min-h-0 overflow-y-auto overscroll-y-contain border border-stone-300 bg-white rounded-lg touch-pan-y"
        style={{ minHeight: 400 }}
        data-testid="schedule-grid"
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerUp}
        onPointerCancel={handlePointerCancel}
        onDragOver={(e) => {
          if (promoteInboxId) e.preventDefault();
        }}
        onDrop={(e) => {
          if (!promoteInboxId || !containerRef.current) return;
          e.preventDefault();
          const rect = containerRef.current.getBoundingClientRect();
          const y = e.clientY - rect.top + containerRef.current.scrollTop;
          let startMin = yToMinutes(y);
          if (startMin < 0) startMin = 0;
          let endMin = startMin + CLICK_BLOCK_MINUTES;
          if (endMin > 24 * 60) {
            endMin = 24 * 60;
            startMin = endMin - CLICK_BLOCK_MINUTES;
          }
          void persistBlock(startMin, endMin);
        }}
        onPointerDown={(e) => {
          // Skip create when the press is on an existing block — the block
          // uses `data-block` so this selector matches all block hits
          // (including resize handles and the inline × button).
          if ((e.target as HTMLElement).closest("[data-block]")) return;
          handlePointerDown(e, "create");
        }}
      >
        <div className="relative" style={{ height: gridHeight }}>
          {slots.map((m) => (
            <div
              key={m}
              className="absolute left-0 right-0 border-t border-stone-200 flex"
              style={{ top: minutesToY(m, startHour, pxPerMin), height: 16 }}
            >
              {m % 60 === 0 && (
                <span className="w-12 text-[10px] text-stone-500 pl-1 -mt-2">
                  {String(Math.floor(m / 60)).padStart(2, "0")}:00
                </span>
              )}
            </div>
          ))}

          {blocks.map((block) => {
            const startMin = minutesOnDay(block.start_utc, date);
            const endMin = minutesOnDay(block.end_utc, date);
            const top = minutesToY(startMin, startHour, pxPerMin);
            const height = (endMin - startMin) * pxPerMin;
            return (
              <BlockCard
                key={block.id}
                block={block}
                top={top}
                height={height}
                onClick={() => openEdit(block)}
                onDelete={() => void deleteBlock(block)}
                suppressClickRef={suppressClickRef}
                onPointerDownBody={(e) => {
                  e.stopPropagation();
                  handlePointerDown(e, "move", block.id, startMin, endMin);
                }}
                onPointerDownTop={(e) => {
                  e.stopPropagation();
                  handlePointerDown(e, "resize-top", block.id, startMin, endMin);
                }}
                onPointerDownBottom={(e) => {
                  e.stopPropagation();
                  handlePointerDown(e, "resize-bottom", block.id, startMin, endMin);
                }}
              />
            );
          })}

          {drag?.preview && (
            <GhostBlock
              top={minutesToY(drag.startMinutes, startHour, pxPerMin)}
              height={(drag.endMinutes - drag.startMinutes) * pxPerMin}
            />
          )}
        </div>
      </div>

      {selected && (
        <div
          className="fixed inset-0 bg-black/40 flex items-center justify-center z-50 p-4"
          data-testid="edit-modal"
          role="dialog"
        >
          <div className="bg-white rounded-lg p-6 w-full max-w-2xl shadow-xl max-h-[90vh] overflow-y-auto">
            <div className="flex items-center justify-between mb-4">
              <h3 className="font-serif text-xl">Edit block</h3>
              <button
                type="button"
                aria-label="Close"
                className="text-stone-500 hover:text-stone-800 text-xl leading-none"
                onClick={closeEdit}
              >
                ×
              </button>
            </div>

            <div className="space-y-3">
              <label className="block text-sm">
                <span className="text-stone-700">Title</span>
                <input
                  className="w-full border rounded px-2 py-1.5 mt-1"
                  value={editTitle}
                  onChange={(e) => setEditTitle(e.target.value)}
                  placeholder="Untitled block"
                  data-testid="edit-title"
                />
              </label>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <label className="block text-sm">
                  <span className="text-stone-700">Date</span>
                  <input
                    type="date"
                    className="w-full border rounded px-2 py-1.5 mt-1"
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
                    className="w-full border rounded px-2 py-1.5 mt-1"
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
                    className="w-full border rounded px-2 py-1.5 mt-1"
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

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <label className="block text-sm">
                  <span className="text-stone-700">Category</span>
                  <select
                    className="w-full border rounded px-2 py-1.5 mt-1"
                    value={editCategory}
                    onChange={(e) =>
                      setEditCategory(e.target.value as BlockCategory)
                    }
                    data-testid="edit-category"
                  >
                    {(["deep", "shallow", "break", "meeting", "buffer"] as const).map(
                      (c) => (
                        <option key={c} value={c}>
                          {c}
                        </option>
                      )
                    )}
                  </select>
                  <span
                    aria-hidden
                    className={`inline-block w-3 h-3 rounded-sm mt-1 ${CATEGORY_COLORS[editCategory]}`}
                  />
                </label>
                <label className="block text-sm">
                  <span className="text-stone-700">Status</span>
                  <select
                    className="w-full border rounded px-2 py-1.5 mt-1"
                    value={editStatus}
                    onChange={(e) =>
                      setEditStatus(e.target.value as Block["status"])
                    }
                    data-testid="edit-status"
                  >
                    {(["planned", "in_progress", "done", "partial", "skipped"] as const).map(
                      (s) => (
                        <option key={s} value={s}>
                          {s}
                        </option>
                      )
                    )}
                  </select>
                </label>
              </div>

              <label className="block text-sm">
                <span className="text-stone-700">Notes</span>
                <textarea
                  rows={4}
                  className="w-full border rounded px-2 py-1.5 mt-1"
                  value={editNotes}
                  onChange={(e) => setEditNotes(e.target.value)}
                  placeholder="Anything you want to remember about this block…"
                  data-testid="edit-notes"
                />
              </label>

              {editError && (
                <p
                  className="text-sm text-red-600"
                  role="alert"
                  data-testid="edit-error"
                >
                  {editError}
                </p>
              )}
            </div>

            <div className="mt-6 flex flex-wrap items-center justify-between gap-2">
              {confirmDelete ? (
                <div className="flex items-center gap-2">
                  <span className="text-sm text-stone-700">Delete this block?</span>
                  <button
                    type="button"
                    className="px-2 py-1 text-sm border rounded hover:bg-stone-100"
                    onClick={() => setConfirmDelete(false)}
                  >
                    Cancel
                  </button>
                  <button
                    type="button"
                    className="px-2 py-1 text-sm bg-red-600 text-white rounded hover:bg-red-700"
                    onClick={() => {
                      if (selected) void deleteBlock(selected);
                    }}
                    data-testid="edit-delete-confirm"
                  >
                    Yes, delete
                  </button>
                </div>
              ) : (
                <button
                  type="button"
                  className="px-3 py-1 text-sm text-red-700 border border-red-300 rounded hover:bg-red-50"
                  onClick={() => setConfirmDelete(true)}
                  data-testid="edit-delete"
                >
                  Delete
                </button>
              )}
              <div className="flex gap-2">
                <button
                  type="button"
                  className="px-3 py-1 border rounded"
                  onClick={closeEdit}
                >
                  Cancel
                </button>
                <button
                  type="button"
                  className="px-3 py-1 bg-stone-800 text-white rounded disabled:opacity-50"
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
  return londonDateStr(new Date(block.start_utc));
}
