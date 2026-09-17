import type { BlockCategory } from "../types";

export interface CategoryStyle {
  /** Card fill, border and hover. */
  card: string;
  /** Solid accent: the bar on the block's left edge, legend dots. */
  accent: string;
  /** Title colour on the card. */
  text: string;
  /** Secondary text (times, notes) on the card. */
  subtext: string;
  /** Focus/active ring. */
  ring: string;
}

// Light tint + dark text on every category keeps text contrast above WCAG AA
// (4.5:1). The old palette put white text on light green, tan and grey.
// Deep work gets the strongest tint: it is the block the day is built around.
export const CATEGORY_STYLES: Record<BlockCategory, CategoryStyle> = {
  deep: {
    card: "bg-indigo-100 border-indigo-200 hover:bg-indigo-200/60",
    accent: "bg-indigo-500",
    text: "text-indigo-950",
    subtext: "text-indigo-700",
    ring: "ring-indigo-500",
  },
  shallow: {
    card: "bg-sky-50 border-sky-200 hover:bg-sky-100",
    accent: "bg-sky-500",
    text: "text-sky-950",
    subtext: "text-sky-700",
    ring: "ring-sky-500",
  },
  meeting: {
    card: "bg-amber-50 border-amber-200 hover:bg-amber-100",
    accent: "bg-amber-500",
    text: "text-amber-950",
    subtext: "text-amber-800",
    ring: "ring-amber-500",
  },
  break: {
    card: "bg-emerald-50 border-emerald-200 hover:bg-emerald-100",
    accent: "bg-emerald-500",
    text: "text-emerald-950",
    subtext: "text-emerald-700",
    ring: "ring-emerald-500",
  },
  buffer: {
    card: "bg-zinc-100 border-zinc-200 hover:bg-zinc-200/70",
    accent: "bg-zinc-400",
    text: "text-zinc-900",
    subtext: "text-zinc-600",
    ring: "ring-zinc-500",
  },
};
