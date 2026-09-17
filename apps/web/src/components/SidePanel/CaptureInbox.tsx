import { useState } from "react";
import type { InboxItem } from "../../types";
import { api, errorMessage } from "../../api/client";
import { useToast } from "../toast/toastContext";
import { INBOX_DRAG_TYPE, type InboxDragPayload } from "./inboxDrag";

interface CaptureInboxProps {
  date: string;
  items: InboxItem[];
  onChange: (items: InboxItem[]) => void;
}

export function CaptureInbox({ date, items, onChange }: CaptureInboxProps) {
  const toast = useToast();
  const [text, setText] = useState("");
  const open = items.filter((i) => !i.triaged_at);

  const add = async () => {
    const value = text.trim();
    if (!value) return;
    try {
      const item = await api.createInbox(date, value);
      onChange([...items, item]);
      setText("");
    } catch (e) {
      toast.show(errorMessage(e, "Could not capture that"), { kind: "error" });
    }
  };

  const triage = async (id: number) => {
    try {
      const updated = await api.triageInbox(id);
      onChange(items.map((i) => (i.id === id ? updated : i)));
    } catch (e) {
      toast.show(errorMessage(e, "Could not triage the item"), { kind: "error" });
    }
  };

  return (
    <section>
      <h3 className="font-serif font-semibold mb-2">Capture Inbox</h3>
      <input
        className="w-full border rounded px-2 py-1 text-sm mb-2"
        placeholder="Quick capture, press Enter"
        aria-label="Quick capture"
        value={text}
        onChange={(e) => setText(e.target.value)}
        onKeyDown={(e) => e.key === "Enter" && add()}
      />
      <ul className="space-y-1">
        {open.map((i) => (
          <li
            key={i.id}
            className="flex items-center gap-2 text-sm border rounded px-2 py-1 bg-stone-50 cursor-grab"
            draggable
            onDragStart={(e) => {
              const payload: InboxDragPayload = { id: i.id, text: i.text };
              e.dataTransfer.setData(INBOX_DRAG_TYPE, JSON.stringify(payload));
              e.dataTransfer.effectAllowed = "copy";
            }}
          >
            <span className="flex-1">{i.text}</span>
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
