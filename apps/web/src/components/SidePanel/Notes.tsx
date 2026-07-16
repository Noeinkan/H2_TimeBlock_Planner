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

  useEffect(() => {
    return () => {
      if (timer.current) clearTimeout(timer.current);
    };
  }, []);

  const handleBlur = () => {
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(async () => {
      const field = label.toLowerCase().includes("grateful") ? "grateful" : "notes";
      await api.updateDay(date, { [field]: value });
    }, 800);
  };

  return (
    <section>
      <h3 className="font-serif font-semibold mb-2">{label}</h3>
      <textarea
        className="w-full border rounded px-2 py-1 text-sm min-h-[80px]"
        value={value}
        onChange={(e) => onChange(e.target.value)}
        onBlur={handleBlur}
      />
    </section>
  );
}
