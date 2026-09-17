import { useEffect, useId, useRef, useState, type ReactNode } from "react";
import { api } from "../../api/client";

export type NotesFieldName = "notes" | "grateful";

interface NotesProps {
  date: string;
  field: NotesFieldName;
  label: string;
  icon?: ReactNode;
  placeholder?: string;
  value: string;
  onChange: (value: string) => void;
}

type SaveState = "idle" | "saving" | "saved" | "error";

const AUTOSAVE_MS = 800;

/**
 * Textarea that saves itself: shortly after typing stops, on blur, and — so
 * nothing typed is lost — when the date changes or the panel unmounts.
 */
export function NotesField({ date, field, label, icon, placeholder, value, onChange }: NotesProps) {
  const id = useId();
  const [saveState, setSaveState] = useState<SaveState>("idle");
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  // The unsaved text and the date it was typed for.
  const pending = useRef<{ date: string; value: string } | null>(null);
  const mounted = useRef(true);

  const flush = async (keepalive = false) => {
    if (timer.current) clearTimeout(timer.current);
    timer.current = null;
    const toSave = pending.current;
    if (!toSave) return;
    pending.current = null;
    if (mounted.current) setSaveState("saving");
    try {
      await api.updateDay(toSave.date, { [field]: toSave.value }, { keepalive });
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
    // Closing the tab or switching app on a phone: send what's pending with a
    // request the browser finishes even after the page is gone.
    const onPageHide = () => void flushRef.current(true);
    window.addEventListener("pagehide", onPageHide);
    return () => {
      mounted.current = false;
      window.removeEventListener("pagehide", onPageHide);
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
    <section className="card p-4">
      <div className="mb-2 flex items-center justify-between">
        <label htmlFor={id} className="section-title flex items-center gap-2">
          {icon}
          {label}
        </label>
        <span className="text-[11px] text-zinc-400 print:hidden" aria-live="polite">
          {saveState === "saving" && "Saving…"}
          {saveState === "saved" && "Saved"}
          {saveState === "error" && <span className="text-red-600">Not saved — check connection</span>}
        </span>
      </div>
      <textarea
        id={id}
        className="input min-h-[84px] resize-y print:hidden"
        placeholder={placeholder}
        value={value}
        onChange={(e) => handleChange(e.target.value)}
        onBlur={() => void flush()}
      />
      {/* A textarea prints clipped to its box; paper gets the full text instead. */}
      <p className="hidden min-h-[3rem] whitespace-pre-wrap text-sm leading-relaxed text-zinc-800 print:block">
        {value}
      </p>
    </section>
  );
}
