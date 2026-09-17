import { useState } from "react";
import { Check, Plus, Target } from "lucide-react";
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
  const doneCount = items.filter((p) => p.done).length;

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
        {items.map((p) => (
          <li key={p.id} className="flex items-start gap-3 rounded-lg px-1 py-1.5">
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
              {p.done ? <Check className="h-3 w-3" strokeWidth={3} aria-hidden /> : p.position}
            </button>
            <span
              className={`text-sm leading-5 ${p.done ? "text-zinc-400 line-through decoration-zinc-300" : "text-zinc-800"}`}
            >
              {p.text}
            </span>
          </li>
        ))}
      </ol>
      {items.length < MAX_PRIORITIES && (
        <div className="mt-1.5 flex items-center gap-2 rounded-lg border border-dashed border-zinc-200 pl-2.5 pr-1 transition focus-within:border-solid focus-within:border-indigo-400 focus-within:ring-4 focus-within:ring-indigo-500/10">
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
