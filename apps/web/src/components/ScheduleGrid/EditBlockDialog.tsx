import { useRef, useState } from "react";
import { api, errorMessage } from "../../api/client";
import type { Block, BlockCategory, BlockStatus } from "../../types";
import {
  ALLOWED_STATUS_TRANSITIONS,
  BLOCK_CATEGORIES,
  CATEGORY_COLORS,
  CATEGORY_LABELS,
  STATUS_LABELS,
} from "../../types";
import { formatDuration } from "../../lib/blocks";
import { londonDateOf, minutesFromMidnightLondon, utcFromLondonMinutes } from "../../lib/tz";
import { Dialog } from "../ui/Dialog";
import { blocksOverlap } from "./overlap";
import { minutesToTimeInput, timeInputToMinutes } from "./timeInput";

interface EditBlockDialogProps {
  block: Block;
  /** Blocks of the day being viewed, for the local overlap check. */
  blocks: Block[];
  onClose: () => void;
  /** `movedDay` is true when the block now lives on another date. */
  onSaved: (updated: Block, movedDay: boolean) => void;
  onDelete: (block: Block) => Promise<boolean>;
}

export function EditBlockDialog({ block, blocks, onClose, onSaved, onDelete }: EditBlockDialogProps) {
  const originalDate = londonDateOf(block.start_utc);
  const [title, setTitle] = useState(block.title);
  const [notes, setNotes] = useState(block.notes || "");
  const [category, setCategory] = useState<BlockCategory>(block.category);
  const [status, setStatus] = useState<BlockStatus>(block.status);
  const [date, setDate] = useState(originalDate);
  const [start, setStart] = useState(minutesToTimeInput(minutesFromMidnightLondon(block.start_utc)));
  const [end, setEnd] = useState(minutesToTimeInput(minutesFromMidnightLondon(block.end_utc)));
  const [error, setError] = useState<string | null>(null);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [saving, setSaving] = useState(false);
  const titleRef = useRef<HTMLInputElement>(null);

  const startMin = timeInputToMinutes(start);
  const endMin = timeInputToMinutes(end);
  const durationMin = startMin != null && endMin != null ? endMin - startMin : null;
  const valid = durationMin != null && durationMin > 0 && date.length > 0;
  const statusOptions: BlockStatus[] = [block.status, ...ALLOWED_STATUS_TRANSITIONS[block.status]];

  const save = async () => {
    if (startMin == null || endMin == null) {
      setError("Start and end times are required");
      return;
    }
    if (endMin <= startMin) {
      setError("End time must be after start time");
      return;
    }
    if (!date) {
      setError("Date is required");
      return;
    }
    const movedDay = date !== originalDate;
    // Only the viewed day's blocks are known locally; the server re-checks
    // overlaps either way.
    if (!movedDay) {
      const conflict = blocksOverlap(blocks, startMin, endMin, block.id);
      if (conflict) {
        setError(`Overlaps with "${conflict.title || "Untitled"}"`);
        return;
      }
    }
    setError(null);
    setSaving(true);
    try {
      const updated = await api.updateBlock(block.id, {
        title,
        category,
        status,
        notes,
        start_utc: utcFromLondonMinutes(date, startMin),
        end_utc: utcFromLondonMinutes(date, endMin),
        ...(movedDay ? { date } : {}),
      });
      onSaved(updated, movedDay);
    } catch (e) {
      setError(errorMessage(e, "Could not save block"));
    } finally {
      setSaving(false);
    }
  };

  const footer = (
    <div className="flex items-center justify-between">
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
            onClick={async () => {
              if (await onDelete(block)) onClose();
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
        <button type="button" className="px-3 py-1 border rounded" onClick={onClose}>
          Cancel
        </button>
        <button
          type="button"
          className="px-3 py-1 bg-stone-800 text-white rounded disabled:opacity-50"
          onClick={save}
          disabled={!valid || saving}
          data-testid="edit-save"
        >
          Save
        </button>
      </div>
    </div>
  );

  return (
    <Dialog
      open
      onClose={onClose}
      title="Edit block"
      size="lg"
      testId="edit-modal"
      initialFocusRef={titleRef}
      footer={footer}
    >
      <form
        className="space-y-3"
        onSubmit={(e) => {
          e.preventDefault();
          if (valid) save();
        }}
      >
        <label className="block text-sm">
          <span className="text-stone-700">Title</span>
          <input
            ref={titleRef}
            className="w-full border rounded px-2 py-1.5 mt-1"
            value={title}
            onChange={(e) => setTitle(e.target.value)}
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
              value={date}
              onChange={(e) => setDate(e.target.value)}
              data-testid="edit-date"
            />
          </label>
          <label className="block text-sm">
            <span className="text-stone-700">Start</span>
            <input
              type="time"
              step={60}
              className="w-full border rounded px-2 py-1.5 mt-1"
              value={start}
              onChange={(e) => setStart(e.target.value)}
              data-testid="edit-start"
            />
          </label>
          <label className="block text-sm">
            <span className="text-stone-700">End</span>
            <input
              type="time"
              step={60}
              className="w-full border rounded px-2 py-1.5 mt-1"
              value={end}
              onChange={(e) => setEnd(e.target.value)}
              data-testid="edit-end"
            />
          </label>
        </div>

        <div className="text-xs text-stone-600" data-testid="edit-duration">
          Duration: {durationMin != null && durationMin > 0 ? formatDuration(durationMin) : "—"}
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <label className="block text-sm">
            <span className="text-stone-700">Category</span>
            <select
              className="w-full border rounded px-2 py-1.5 mt-1"
              value={category}
              onChange={(e) => setCategory(e.target.value as BlockCategory)}
              data-testid="edit-category"
            >
              {BLOCK_CATEGORIES.map((c) => (
                <option key={c} value={c}>
                  {CATEGORY_LABELS[c]}
                </option>
              ))}
            </select>
            <span
              aria-hidden
              className={`inline-block w-3 h-3 rounded-sm mt-1 ${CATEGORY_COLORS[category]}`}
            />
          </label>
          <label className="block text-sm">
            <span className="text-stone-700">Status</span>
            <select
              className="w-full border rounded px-2 py-1.5 mt-1"
              value={status}
              onChange={(e) => setStatus(e.target.value as BlockStatus)}
              data-testid="edit-status"
            >
              {statusOptions.map((s) => (
                <option key={s} value={s}>
                  {STATUS_LABELS[s]}
                </option>
              ))}
            </select>
          </label>
        </div>

        <label className="block text-sm">
          <span className="text-stone-700">Notes</span>
          <textarea
            rows={4}
            className="w-full border rounded px-2 py-1.5 mt-1"
            value={notes}
            onChange={(e) => setNotes(e.target.value)}
            placeholder="Anything you want to remember about this block…"
            data-testid="edit-notes"
          />
        </label>

        {error && (
          <p className="text-sm text-red-600" role="alert" data-testid="edit-error">
            {error}
          </p>
        )}
      </form>
    </Dialog>
  );
}
