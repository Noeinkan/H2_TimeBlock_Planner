import { useState } from "react";
import { Check, Plus, Target, X } from "lucide-react";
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
  const [editing, setEditing] = useState<{ id: number; text: string } | null>(null);
  const sorted = [...items].sort((a, b) => a.position - b.position);
  const doneCount = items.filter((p) => p.done).length;

  const fail = (e: unknown, fallback: string) => toast.show(errorMessage(e, fallback), { kind: "error" });

  const add = async () => {
    const text = draft.trim();
    if (!text || items.length >= MAX_PRIORITIES) return;
    try {
      const p = await api.createPriority(date, text);
      onChange([...items, p]);
      setDraft("");
    } catch (e) {
      fail(e, "Could not add the priority");
    }
  };

  const toggle = async (p: TopPriority) => {
    try {
      const updated = await api.updatePriority(date, p.id, { done: !p.done });
      onChange(items.map((i) => (i.id === p.id ? updated : i)));
    } catch (e) {
      fail(e, "Could not update the priority");
    }
  };

  const commitEdit = async () => {
    if (!editing) return;
    const original = items.find((i) => i.id === editing.id);
    const text = editing.text.trim();
    setEditing(null);
    if (!original || !text || text === original.text) return;
    try {
      const updated = await api.updatePriority(date, original.id, { text });
      onChange(items.map((i) => (i.id === original.id ? updated : i)));
    } catch (e) {
      fail(e, "Could not rename the priority");
    }
  };

  const remove = async (p: TopPriority) => {
    try {
      await api.deletePriority(date, p.id);
      onChange(items.filter((i) => i.id !== p.id));
    } catch (e) {
      fail(e, "Could not remove the priority");
    }
  };

  return (
    <section className="card p-4">
      <div className="mb-2 flex items-center justify-between">
        <h3 className="section-title flex items-center gap-2">
          <Target className="h-4 w-4 text-indigo-500" aria-hidden />
          Top Priorities
        </h3>
        {items.length > 0 && (
          <span className="text-xs text-zinc-400 tabular">
            {doneCount}/{items.length} done
          </span>
        )}
      </div>
      <ol className="space-y-0.5">
        {sorted.map((p, index) => (
          <li key={p.id} className="group flex items-start gap-3 rounded-lg py-1.5 pl-1 pr-0.5">
            <button
              type="button"
              role="checkbox"
              aria-checked={p.done}
              aria-label={`Mark "${p.text}" done`}
              onClick={() => toggle(p)}
              className={`mt-px flex h-5 w-5 shrink-0 items-center justify-center rounded-full border text-[11px] font-semibold tabular transition ${
                p.done
                  ? "border-indigo-500 bg-indigo-500 text-white"
                  : "border-zinc-300 text-zinc-500 hover:border-indigo-400 hover:text-indigo-600"
              }`}
            >
              {p.done ? <Check className="h-3 w-3" strokeWidth={3} aria-hidden /> : index + 1}
            </button>
            {editing?.id === p.id ? (
              <input
                autoFocus
                className="-my-1 h-7 min-w-0 flex-1 rounded-md border border-indigo-400 px-2 text-sm outline-none ring-4 ring-indigo-500/10"
                aria-label="Priority text"
                value={editing.text}
                onChange={(e) => setEditing({ id: p.id, text: e.target.value })}
                onBlur={commitEdit}
                onKeyDown={(e) => {
                  if (e.key === "Enter") commitEdit();
                  if (e.key === "Escape") setEditing(null);
                }}
              />
            ) : (
              <button
                type="button"
                className={`min-w-0 flex-1 cursor-text text-left text-sm leading-5 ${
                  p.done ? "text-zinc-400 line-through decoration-zinc-300" : "text-zinc-800"
                }`}
                title="Click to edit"
                onClick={() => setEditing({ id: p.id, text: p.text })}
              >
                {p.text}
              </button>
            )}
            <button
              type="button"
              aria-label={`Remove "${p.text}"`}
              className="flex h-5 w-5 shrink-0 items-center justify-center rounded text-zinc-400 transition hover:bg-zinc-100 hover:text-zinc-700 focus:opacity-100 sm:opacity-0 sm:group-hover:opacity-100 print:hidden"
              onClick={() => remove(p)}
            >
              <X className="h-3.5 w-3.5" aria-hidden />
            </button>
          </li>
        ))}
      </ol>
      {items.length < MAX_PRIORITIES && (
        <div className="mt-1.5 flex items-center gap-2 rounded-lg border border-dashed print:hidden border-zinc-200 pl-2.5 pr-1 transition focus-within:border-solid focus-within:border-indigo-400 focus-within:ring-4 focus-within:ring-indigo-500/10">
          <Plus className="h-4 w-4 shrink-0 text-zinc-400" aria-hidden />
          <input
            className="h-9 min-w-0 flex-1 bg-transparent text-sm text-zinc-900 outline-none placeholder:text-zinc-400"
            placeholder={items.length === 0 ? "What matters most today?" : "Add a priority"}
            aria-label="New top priority"
            value={draft}
            onChange={(e) => setDraft(e.target.value)}
            onKeyDown={(e) => e.key === "Enter" && add()}
          />
          {draft.trim() && (
            <button type="button" className="btn btn-ghost btn-sm" onClick={add}>
              Add
            </button>
          )}
        </div>
      )}
    </section>
  );
}
