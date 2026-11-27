import { useState } from "react";
import type { TopPriority } from "../../types";
import { api } from "../../api/client";

interface TopPrioritiesProps {
  date: string;
  items: TopPriority[];
  onChange: (items: TopPriority[]) => void;
}

export function TopPriorities({ date, items, onChange }: TopPrioritiesProps) {
  const [draft, setDraft] = useState("");

  const add = async () => {
    if (!draft.trim() || items.length >= 3) return;
    const p = await api.createPriority(date, draft.trim());
    onChange([...items, p]);
    setDraft("");
  };

  const toggle = async (p: TopPriority) => {
    const updated = await api.updatePriority(date, p.id, { done: !p.done });
    onChange(items.map((i) => (i.id === p.id ? updated : i)));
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
              aria-label={`MIT ${p.position}`}
            />
            <span className={p.done ? "line-through text-stone-400" : ""}>{p.text}</span>
          </li>
        ))}
      </ul>
      {items.length < 3 && (
        <div className="flex gap-1">
          <input
            className="flex-1 border rounded px-2 py-1 text-sm"
            placeholder="Add MIT…"
            value={draft}
            onChange={(e) => setDraft(e.target.value)}
            onKeyDown={(e) => e.key === "Enter" && add()}
          />
          <button type="button" className="px-2 border rounded text-sm" onClick={add}>
            +
          </button>
        </div>
      )}
    </section>
  );
}
