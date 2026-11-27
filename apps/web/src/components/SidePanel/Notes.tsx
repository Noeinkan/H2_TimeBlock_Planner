import { useEffect, useRef } from "react";
import { api } from "../../api/client";

interface NotesProps {
  date: string;
  value: string;
  onChange: (value: string) => void;
  label: string;
}

export function NotesField({ date, value, onChange, label }: NotesProps) {
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const latest = useRef({
    date,
    field: "notes" as "notes" | "grateful",
    value,
    dirty: false,
  });
  const field = label.toLowerCase().includes("grateful") ? "grateful" : "notes";
  // While a typed value is unsaved, keep the day it belongs to. A later render
  // with a new date prop must not retarget that save.
  if (!latest.current.dirty) {
    latest.current.date = date;
    latest.current.field = field;
    latest.current.value = value;
  }

  const flush = () => {
    if (timer.current) {
      clearTimeout(timer.current);
      timer.current = null;
    }
    if (!latest.current.dirty) return;
    latest.current.dirty = false;
    const payload = latest.current;
    void api.updateDay(payload.date, { [payload.field]: payload.value });
  };

  // Date changes unmount this field. A blur-only timer would be cleared and
  // the typed text would never reach the server.
  useEffect(() => {
    return () => {
      flush();
    };
    // flush reads the ref; the cleanup must run only on unmount.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const handleChange = (next: string) => {
    latest.current = { ...latest.current, value: next, dirty: true };
    onChange(next);
  };

  const handleBlur = () => {
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(() => {
      flush();
    }, 800);
  };

  return (
    <section>
      <h3 className="font-serif font-semibold mb-2">{label}</h3>
      <textarea
        className="w-full border rounded px-2 py-1 text-sm min-h-[80px]"
        value={value}
        onChange={(e) => handleChange(e.target.value)}
        onBlur={handleBlur}
      />
    </section>
  );
}
