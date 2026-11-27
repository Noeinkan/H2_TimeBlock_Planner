import { useState } from "react";
import { CalendarPlus, Check, CornerDownLeft, GripVertical, Inbox } from "lucide-react";
import type { InboxItem } from "../../types";
import { api, errorMessage } from "../../api/client";
import { useToast } from "../toast/toastContext";
import { INBOX_DRAG_TYPE, type InboxDragPayload } from "./inboxDrag";

interface CaptureInboxProps {
  date: string;
  items: InboxItem[];
  onChange: (items: InboxItem[]) => void;
  /** Turn the item into a block in the next free slot. */
  onSchedule?: (item: InboxItem) => void;
}

/** DOM id of the capture field, focused by the "c" shortcut. */
export const QUICK_CAPTURE_ID = "quick-capture";

export function CaptureInbox({ date, items, onChange, onSchedule }: CaptureInboxProps) {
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
    <section className="card p-4">
      <div className="mb-3 flex items-center justify-between">
        <h3 className="section-title flex items-center gap-2">
          <Inbox className="h-4 w-4 text-sky-500" aria-hidden />
          Capture Inbox
        </h3>
        {open.length > 0 && (
          <span className="rounded-full bg-zinc-100 px-2 py-0.5 text-xs font-medium text-zinc-600 tabular">
            {open.length}
          </span>
        )}
      </div>
      <div className="relative print:hidden">
        <input
          id={QUICK_CAPTURE_ID}
          className="input pr-9"
          placeholder="Quick capture, press Enter"
          aria-label="Quick capture"
          value={text}
          onChange={(e) => setText(e.target.value)}
          onKeyDown={(e) => e.key === "Enter" && add()}
        />
        <CornerDownLeft
          className="pointer-events-none absolute right-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-zinc-300"
          aria-hidden
        />
      </div>

      {open.length === 0 ? (
        <p className="mt-3 text-xs leading-relaxed text-zinc-500">
          Nothing waiting. Jot down anything that pops up mid-block and deal with it later.
        </p>
      ) : (
        <>
          <ul className="mt-3 space-y-1.5">
            {open.map((i) => (
              <li
                key={i.id}
                className="group flex cursor-grab items-center gap-1.5 rounded-lg border border-zinc-100 bg-zinc-50/70 py-1.5 pl-1 pr-1.5 text-sm text-zinc-800 transition hover:border-zinc-200 hover:bg-white active:cursor-grabbing"
                draggable
                onDragStart={(e) => {
                  const payload: InboxDragPayload = { id: i.id, text: i.text };
                  e.dataTransfer.setData(INBOX_DRAG_TYPE, JSON.stringify(payload));
                  e.dataTransfer.effectAllowed = "copy";
                }}
              >
                <GripVertical className="h-4 w-4 shrink-0 text-zinc-300 group-hover:text-zinc-400 print:hidden" aria-hidden />
                <span className="min-w-0 flex-1 break-words leading-snug">
                  {i.external_url ? (
                    <a className="underline" href={i.external_url} target="_blank" rel="noreferrer">
                      {i.text}
                    </a>
                  ) : i.text}
                </span>
                {onSchedule && (
                  <button
                    type="button"
                    className="btn btn-ghost btn-icon btn-sm h-7 w-7 shrink-0 text-zinc-400 print:hidden"
                    aria-label={`Schedule "${i.text}" in the next free slot`}
                    title="Schedule in the next free slot"
                    onClick={() => onSchedule(i)}
                  >
                    <CalendarPlus className="h-4 w-4" aria-hidden />
                  </button>
                )}
                <button
                  type="button"
                  className="btn btn-ghost btn-icon btn-sm h-7 w-7 shrink-0 text-zinc-400 print:hidden"
                  aria-label={`Mark "${i.text}" as triaged`}
                  title="Mark as triaged"
                  onClick={() => triage(i.id)}
                >
                  <Check className="h-4 w-4" aria-hidden />
                </button>
              </li>
            ))}
          </ul>
          <p className="mt-2 hidden text-[11px] text-zinc-400 lg:block print:hidden">
            Drag an item onto the schedule, or use the calendar button, to turn it into a block.
          </p>
        </>
      )}
    </section>
  );
}
