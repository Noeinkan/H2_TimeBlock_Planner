import { useState } from "react";
import type { InboxItem } from "../../types";
import { api } from "../../api/client";

interface CaptureInboxProps {
  date: string;
  items: InboxItem[];
  onChange: (items: InboxItem[]) => void;
  onDragStart: (id: number) => void;
  onDragEnd?: () => void;
}

export function CaptureInbox({ date, items, onChange, onDragStart, onDragEnd }: CaptureInboxProps) {
  const [text, setText] = useState("");

  const add = async () => {
    if (!text.trim()) return;
    const item = await api.createInbox(date, text.trim());
    onChange([...items, item]);
    setText("");
  };

  const triage = async (id: number) => {
    const updated = await api.triageInbox(id);
    onChange(items.map((i) => (i.id === id ? updated : i)));
  };

  return (
    <section>
      <h3 className="font-serif font-semibold mb-2">Capture Inbox</h3>
      <input
        className="w-full border rounded px-2 py-1 text-sm mb-2"
        placeholder="Quick capture, press Enter"
        value={text}
        onChange={(e) => setText(e.target.value)}
        onKeyDown={(e) => e.key === "Enter" && add()}
      />
      <ul className="space-y-1">
        {items
          .filter((i) => !i.triaged_at)
          .map((i) => (
            <li
              key={i.id}
              className="flex items-center gap-2 text-sm border rounded px-2 py-1 bg-stone-50 cursor-grab"
              draggable
              onDragStart={() => onDragStart(i.id)}
              onDragEnd={() => onDragEnd?.()}
            >
              <span className="flex-1">
                {i.external_url ? (
                  <a href={i.external_url} target="_blank" rel="noreferrer" className="underline">
                    {i.text}
                  </a>
                ) : (
                  i.text
                )}
              </span>
              <button
                type="button"
                className="text-xs text-stone-500 hover:text-stone-800"
                onClick={() => triage(i.id)}
              >
                Triage
              </button>
            </li>
          ))}
      </ul>
    </section>
  );
}
