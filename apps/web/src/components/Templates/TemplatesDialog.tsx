import { useEffect, useState } from "react";
import { LayoutTemplate, Trash2 } from "lucide-react";
import { api, errorMessage } from "../../api/client";
import type { Block, DayBundle, DayTemplate } from "../../types";
import { formatDuration } from "../../lib/blocks";
import { CATEGORY_STYLES } from "../../lib/categoryStyles";
import { formatLongDate } from "../../lib/dates";
import { useToast } from "../toast/toastContext";
import { Dialog } from "../ui/Dialog";

interface TemplatesDialogProps {
  open: boolean;
  onClose: () => void;
  /** The day being viewed: saved from, and applied to. */
  date: string;
  blocks: Block[];
  onApplied: (bundle: DayBundle) => void;
}

const hhmm = (minute: number) =>
  `${String(Math.floor(minute / 60) % 24).padStart(2, "0")}:${String(minute % 60).padStart(2, "0")}`;

export function TemplatesDialog({ open, onClose, date, blocks, onApplied }: TemplatesDialogProps) {
  const toast = useToast();
  const [templates, setTemplates] = useState<DayTemplate[] | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [name, setName] = useState("");
  const [saveError, setSaveError] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState<number | null>(null);

  useEffect(() => {
    if (!open) return;
    let cancelled = false;
    setLoadError(null);
    setSaveError(null);
    setConfirmDeleteId(null);
    api
      .listTemplates()
      .then((list) => !cancelled && setTemplates(list))
      .catch((e) => !cancelled && setLoadError(errorMessage(e, "Could not load templates")));
    return () => {
      cancelled = true;
    };
  }, [open]);

  const save = async () => {
    const trimmed = name.trim();
    if (!trimmed) return;
    setBusy("save");
    setSaveError(null);
    try {
      const created = await api.createTemplate(trimmed, date);
      setTemplates((prev) =>
        [...(prev ?? []), created].sort((a, b) => a.name.localeCompare(b.name, "en", { sensitivity: "base" }))
      );
      setName("");
      toast.show(`Saved "${created.name}" (${created.blocks.length} blocks)`, { kind: "success" });
    } catch (e) {
      setSaveError(errorMessage(e, "Could not save the template"));
    } finally {
      setBusy(null);
    }
  };

  const apply = async (template: DayTemplate) => {
    setBusy(`apply-${template.id}`);
    try {
      const result = await api.applyTemplate(template.id, date);
      onApplied(result.bundle);
      onClose();
      const added = `Added ${result.created} ${result.created === 1 ? "block" : "blocks"} from "${template.name}"`;
      toast.show(
        result.skipped ? `${added}; ${result.skipped} skipped because they overlap existing blocks` : added,
        { kind: result.created ? "success" : "info" }
      );
    } catch (e) {
      toast.show(errorMessage(e, "Could not apply the template"), { kind: "error" });
    } finally {
      setBusy(null);
    }
  };

  const remove = async (template: DayTemplate) => {
    setBusy(`delete-${template.id}`);
    try {
      await api.deleteTemplate(template.id);
      setTemplates((prev) => prev?.filter((t) => t.id !== template.id) ?? null);
      setConfirmDeleteId(null);
    } catch (e) {
      toast.show(errorMessage(e, "Could not delete the template"), { kind: "error" });
    } finally {
      setBusy(null);
    }
  };

  return (
    <Dialog
      open={open}
      onClose={onClose}
      title="Day templates"
      description="Save a typical day once, then lay it out on any date in one click."
      size="md"
    >
      <section>
        <h3 className="field-label">Save {formatLongDate(date)} as a template</h3>
        {blocks.length === 0 ? (
          <p className="rounded-lg bg-zinc-50 px-3 py-2 text-sm text-zinc-500">
            This day has no blocks yet. Plan it first, then save it.
          </p>
        ) : (
          <form
            className="flex gap-2"
            onSubmit={(e) => {
              e.preventDefault();
              save();
            }}
          >
            <input
              className="input"
              placeholder="e.g. Office day"
              aria-label="Template name"
              maxLength={80}
              value={name}
              onChange={(e) => setName(e.target.value)}
            />
            <button type="submit" className="btn btn-primary" disabled={!name.trim() || busy === "save"}>
              {busy === "save" ? "Saving…" : "Save"}
            </button>
          </form>
        )}
        {saveError && (
          <p className="mt-2 text-sm text-red-600" role="alert">
            {saveError}
          </p>
        )}
      </section>

      <section className="mt-6">
        <h3 className="field-label">Apply to this day</h3>
        {loadError && (
          <p className="text-sm text-red-600" role="alert">
            {loadError}
          </p>
        )}
        {!loadError && templates === null && <p className="text-sm text-zinc-500">Loading…</p>}
        {templates?.length === 0 && (
          <div className="flex items-center gap-3 rounded-lg border border-dashed border-zinc-200 px-4 py-5 text-sm text-zinc-500">
            <LayoutTemplate className="h-5 w-5 shrink-0 text-zinc-300" aria-hidden />
            No templates yet. Save a day you'd like to repeat.
          </div>
        )}
        <ul className="space-y-2">
          {templates?.map((t) => {
            const first = Math.min(...t.blocks.map((b) => b.start_minute));
            const last = Math.max(...t.blocks.map((b) => b.end_minute));
            const span = Math.max(1, last - first);
            const total = t.blocks.reduce((s, b) => s + b.end_minute - b.start_minute, 0);
            return (
              <li key={t.id} className="rounded-xl border border-zinc-200 p-3">
                <div className="flex items-center justify-between gap-3">
                  <div className="min-w-0">
                    <p className="truncate text-sm font-medium text-zinc-900">{t.name}</p>
                    <p className="text-xs text-zinc-500 tabular">
                      {t.blocks.length} blocks · {hhmm(first)}–{hhmm(last)} · {formatDuration(total)}
                    </p>
                  </div>
                  {confirmDeleteId === t.id ? (
                    <div className="flex shrink-0 items-center gap-1">
                      <button type="button" className="btn btn-ghost btn-sm" onClick={() => setConfirmDeleteId(null)}>
                        Keep
                      </button>
                      <button
                        type="button"
                        className="btn btn-danger btn-sm"
                        disabled={busy === `delete-${t.id}`}
                        onClick={() => remove(t)}
                      >
                        Delete
                      </button>
                    </div>
                  ) : (
                    <div className="flex shrink-0 items-center gap-1">
                      <button
                        type="button"
                        className="btn btn-ghost btn-icon btn-sm text-zinc-400"
                        aria-label={`Delete template "${t.name}"`}
                        onClick={() => setConfirmDeleteId(t.id)}
                      >
                        <Trash2 className="h-4 w-4" aria-hidden />
                      </button>
                      <button
                        type="button"
                        className="btn btn-secondary btn-sm"
                        disabled={busy === `apply-${t.id}`}
                        onClick={() => apply(t)}
                      >
                        Apply
                      </button>
                    </div>
                  )}
                </div>
                {/* Miniature of the day: where each block sits between the first and last. */}
                <div className="relative mt-2.5 h-2 overflow-hidden rounded-full bg-zinc-100" aria-hidden>
                  {t.blocks.map((b, i) => (
                    <span
                      key={i}
                      className={`absolute inset-y-0 ${CATEGORY_STYLES[b.category].accent}`}
                      style={{
                        left: `${((b.start_minute - first) / span) * 100}%`,
                        width: `calc(${((b.end_minute - b.start_minute) / span) * 100}% - 1px)`,
                      }}
                    />
                  ))}
                </div>
              </li>
            );
          })}
        </ul>
        {templates && templates.length > 0 && (
          <p className="mt-3 text-xs text-zinc-500">
            Blocks that would overlap something already on this day are skipped.
          </p>
        )}
      </section>
    </Dialog>
  );
}
