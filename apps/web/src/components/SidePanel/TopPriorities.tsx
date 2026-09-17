import { useState } from "react";
import type { TopPriority } from "../../types";
import { api, errorMessage } from "../../api/client";
import { useToast } from "../toast/toastContext";

interface TopPrioritiesProps {
  date: string;
  items: TopPriority[];
  onChange: (items: TopPriority[]) => void;
}

const MAX_PRIORITIES = 3;

export function TopPriorities({ date, items, onChange }: TopPrioritiesProps) {
  const toast = useToast();
  const [draft, setDraft] = useState("");

  const add = async () => {
    const text = draft.trim();
    if (!text || items.length >= MAX_PRIORITIES) return;
    try {
      const p = await api.createPriority(date, text);
      onChange([...items, p]);
      setDraft("");
    } catch (e) {
      toast.show(errorMessage(e, "Could not add the priority"), { kind: "error" });
    }
  };

  const toggle = async (p: TopPriority) => {
    try {
      const updated = await api.updatePriority(date, p.id, { done: !p.done });
      onChange(items.map((i) => (i.id === p.id ? updated : i)));
    } catch (e) {
      toast.show(errorMessage(e, "Could not update the priority"), { kind: "error" });
    }
  };

  return (
    <section>
      <h3 className="font-serif font-semibold mb-2">Top Priorities</h3>
      <ul className="space-y-2 mb-2">
        {items.map((p) => (
          <li key={p.id} className="flex items-start gap-2">
            <input
              type="checkbox"
              checked={p.done}
              onChange={() => toggle(p)}
              aria-label={`Mark "${p.text}" done`}
            />
            <span className={p.done ? "line-through text-stone-400" : ""}>{p.text}</span>
          </li>
        ))}
      </ul>
      {items.length < MAX_PRIORITIES && (
        <div className="flex gap-1">
          <input
            className="flex-1 border rounded px-2 py-1 text-sm"
            placeholder="Add MIT…"
            aria-label="New top priority"
            value={draft}
            onChange={(e) => setDraft(e.target.value)}
            onKeyDown={(e) => e.key === "Enter" && add()}
          />
          <button type="button" className="px-2 border rounded text-sm" onClick={add} aria-label="Add priority">
            +
          </button>
        </div>
      )}
    </section>
  );
}
