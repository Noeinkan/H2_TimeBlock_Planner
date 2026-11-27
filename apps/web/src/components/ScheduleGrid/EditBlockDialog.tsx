import { useRef, useState } from "react";
import { Trash2 } from "lucide-react";
import { api, errorMessage } from "../../api/client";
import type { Block, BlockCategory, BlockStatus } from "../../types";
import {
  ALLOWED_STATUS_TRANSITIONS,
  BLOCK_CATEGORIES,
  CATEGORY_LABELS,
  STATUS_LABELS,
} from "../../types";
import { formatDuration } from "../../lib/blocks";
import { CATEGORY_STYLES } from "../../lib/categoryStyles";
import { londonDateOf, minutesFromMidnightLondon, utcFromLondonMinutes } from "../../lib/tz";
import { Dialog } from "../ui/Dialog";
import { LinearBlockLink } from "./LinearBlockLink";
import { blocksOverlap } from "./overlap";
import { minutesToTimeInput, timeInputToMinutes } from "./timeInput";

interface EditBlockDialogProps {
  block: Block;
  /** Blocks of the day being viewed, for the conflict warning. */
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
  const conflict = date === originalDate && startMin != null && endMin != null && valid
    ? blocksOverlap(blocks, startMin, endMin, block.id, date)
    : null;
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
    <div className="flex items-center justify-between gap-2">
      {confirmDelete ? (
        <div className="flex items-center gap-2">
          <span className="text-sm text-zinc-700">Delete this block?</span>
          <button type="button" className="btn btn-ghost btn-sm" onClick={() => setConfirmDelete(false)}>
            Keep
          </button>
          <button
            type="button"
            className="btn btn-danger btn-sm"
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
          className="btn btn-danger-ghost btn-sm -ml-2"
          onClick={() => setConfirmDelete(true)}
          data-testid="edit-delete"
        >
          <Trash2 className="h-3.5 w-3.5" aria-hidden />
          Delete
        </button>
      )}
      {!confirmDelete && (
        <div className="flex gap-2">
          <button type="button" className="btn btn-secondary" onClick={onClose}>
            Cancel
          </button>
          <button
            type="button"
            className="btn btn-primary"
            onClick={save}
            disabled={!valid || saving}
            data-testid="edit-save"
          >
            {saving ? "Saving…" : "Save"}
          </button>
        </div>
      )}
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
        className="space-y-4"
        onSubmit={(e) => e.preventDefault()}
        onKeyDown={(e) => {
          // Enter in a single-line field saves; in the notes box it takes
          // Ctrl/Cmd+Enter, so plain Enter still makes a new line.
          const inTextarea = e.target instanceof HTMLTextAreaElement;
          const isInput = e.target instanceof HTMLInputElement;
          if (e.key !== "Enter" || (!isInput && !inTextarea)) return;
          if (inTextarea && !(e.ctrlKey || e.metaKey)) return;
          e.preventDefault();
          if (valid && !saving) save();
        }}
      >
        <LinearBlockLink block={block} className="min-h-8 text-sm font-medium" />
        <div>
          <label className="field-label" htmlFor="edit-block-title">
            Title
          </label>
          <input
            id="edit-block-title"
            ref={titleRef}
            className="input h-10 text-base sm:text-sm"
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            placeholder="What are you working on?"
            data-testid="edit-title"
          />
        </div>

        <div className="grid grid-cols-2 gap-3 sm:grid-cols-[1.4fr_1fr_1fr]">
          <div className="col-span-2 sm:col-span-1">
            <label className="field-label" htmlFor="edit-block-date">
              Date
            </label>
            <input
              id="edit-block-date"
              type="date"
              className="input tabular"
              value={date}
              onChange={(e) => setDate(e.target.value)}
              data-testid="edit-date"
            />
          </div>
          <div>
            <label className="field-label" htmlFor="edit-block-start">
              Start
            </label>
            <input
              id="edit-block-start"
              type="time"
              step={60}
              className="input tabular"
              value={start}
              onChange={(e) => setStart(e.target.value)}
              data-testid="edit-start"
            />
          </div>
          <div>
            <label className="field-label" htmlFor="edit-block-end">
              End
            </label>
            <input
              id="edit-block-end"
              type="time"
              step={60}
              className="input tabular"
              value={end}
              onChange={(e) => setEnd(e.target.value)}
              data-testid="edit-end"
            />
          </div>
        </div>
        <p className="-mt-2 text-xs text-zinc-500 tabular" data-testid="edit-duration">
          Duration: {durationMin != null && durationMin > 0 ? formatDuration(durationMin) : "—"}
        </p>

        {conflict && (
          <p className="rounded-lg bg-amber-50 px-3 py-2 text-sm text-amber-900" role="status">
            Overlaps with “{conflict.title || "Untitled"}”
          </p>
        )}

        <fieldset>
          <legend className="field-label">Category</legend>
          <div className="flex flex-wrap gap-1.5" role="radiogroup" data-testid="edit-category">
            {BLOCK_CATEGORIES.map((c) => {
              const checked = c === category;
              return (
                <button
                  key={c}
                  type="button"
                  role="radio"
                  aria-checked={checked}
                  onClick={() => setCategory(c)}
                  className={`inline-flex h-8 items-center gap-1.5 rounded-full border px-3 text-[13px] font-medium transition ${
                    checked
                      ? "border-zinc-900 bg-zinc-900 text-white"
                      : "border-zinc-200 bg-white text-zinc-700 hover:border-zinc-300"
                  }`}
                >
                  <span aria-hidden className={`h-2 w-2 rounded-full ${CATEGORY_STYLES[c].accent}`} />
                  {CATEGORY_LABELS[c]}
                </button>
              );
            })}
          </div>
        </fieldset>

        <fieldset>
          <legend className="field-label">Status</legend>
          {statusOptions.length === 1 ? (
            <p className="text-sm text-zinc-600">
              {STATUS_LABELS[block.status]} <span className="text-zinc-400">· outcome already recorded</span>
            </p>
          ) : (
            <div className="segmented flex-wrap" role="radiogroup" data-testid="edit-status">
              {statusOptions.map((s) => (
                <button
                  key={s}
                  type="button"
                  role="radio"
                  aria-checked={s === status}
                  aria-pressed={s === status}
                  onClick={() => setStatus(s)}
                >
                  {STATUS_LABELS[s]}
                </button>
              ))}
            </div>
          )}
        </fieldset>

        <div>
          <label className="field-label" htmlFor="edit-block-notes">
            Notes
          </label>
          <textarea
            id="edit-block-notes"
            rows={3}
            className="input resize-y"
            value={notes}
            onChange={(e) => setNotes(e.target.value)}
            placeholder="Anything you want to remember about this block…"
            data-testid="edit-notes"
          />
        </div>

        {error && (
          <p className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700" role="alert" data-testid="edit-error">
            {error}
          </p>
        )}
      </form>
    </Dialog>
  );
}
