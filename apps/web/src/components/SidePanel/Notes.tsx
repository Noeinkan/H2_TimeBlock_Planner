import { useEffect, useId, useRef, useState } from "react";
import { api } from "../../api/client";

export type NotesFieldName = "notes" | "grateful";

interface NotesProps {
  date: string;
  field: NotesFieldName;
  label: string;
  value: string;
  onChange: (value: string) => void;
}

type SaveState = "idle" | "saving" | "saved" | "error";

const AUTOSAVE_MS = 800;

/**
 * Textarea that saves itself: shortly after typing stops, on blur, and — so
 * nothing typed is lost — when the date changes or the panel unmounts.
 */
export function NotesField({ date, field, label, value, onChange }: NotesProps) {
  const id = useId();
  const [saveState, setSaveState] = useState<SaveState>("idle");
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  // The unsaved text and the date it was typed for.
  const pending = useRef<{ date: string; value: string } | null>(null);
  const mounted = useRef(true);

  const flush = async () => {
    if (timer.current) clearTimeout(timer.current);
    timer.current = null;
    const toSave = pending.current;
    if (!toSave) return;
    pending.current = null;
    if (mounted.current) setSaveState("saving");
    try {
      await api.updateDay(toSave.date, { [field]: toSave.value });
      if (mounted.current) setSaveState("saved");
    } catch {
      if (mounted.current) setSaveState("error");
    }
  };
  const flushRef = useRef(flush);
  flushRef.current = flush;

  // Switching date: save what was typed for the previous one.
  useEffect(() => () => void flushRef.current(), [date]);

  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);

  const handleChange = (next: string) => {
    onChange(next);
    pending.current = { date, value: next };
    setSaveState("idle");
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(() => void flushRef.current(), AUTOSAVE_MS);
  };

  return (
    <section>
      <div className="flex items-baseline justify-between mb-2">
        <label htmlFor={id} className="font-serif font-semibold">
          {label}
        </label>
        <span className="text-xs text-stone-500" aria-live="polite">
          {saveState === "saving" && "Saving…"}
          {saveState === "saved" && "Saved"}
          {saveState === "error" && <span className="text-red-600">Not saved — check connection</span>}
        </span>
      </div>
      <textarea
        id={id}
        className="w-full border rounded px-2 py-1 text-sm min-h-[80px]"
        value={value}
        onChange={(e) => handleChange(e.target.value)}
        onBlur={() => void flush()}
      />
    </section>
  );
}
