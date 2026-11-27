import { CircleCheck, CircleSlash, Contrast, TriangleAlert, X } from "lucide-react";
import type { Block, BlockCategory } from "../../types";
import { CATEGORY_LABELS, STATUS_LABELS } from "../../types";
import { CATEGORY_STYLES } from "../../lib/categoryStyles";
import { formatTimeLondon } from "../../lib/tz";

interface BlockProps {
  block: Block;
  top: number;
  height: number;
  selected?: boolean;
  dimmed?: boolean;
  inColumn?: boolean;
  lane?: number;
  lanes?: number;
  onPointerDownBody: (e: React.PointerEvent) => void;
  onPointerDownTop: (e: React.PointerEvent) => void;
  onPointerDownBottom: (e: React.PointerEvent) => void;
  onClick: () => void;
  /** Triggered when the user clicks the inline × button (top-right). */
  onDelete: (e: React.MouseEvent) => void;
}

/** Vertical breathing room between back-to-back blocks. */
const GAP_PX = 2;
/** Below this height title and time share one line. */
const ONE_LINE_PX = 44;
/** Below this height the text shrinks to fit a 15-minute block. */
const TINY_PX = 22;

const STATUS_ICON = {
  done: CircleCheck,
  partial: Contrast,
  skipped: CircleSlash,
} as const;

export function BlockCard({
  block,
  top,
  height,
  selected,
  dimmed = false,
  inColumn = false,
  lane = 0,
  lanes = 1,
  onPointerDownBody,
  onPointerDownTop,
  onPointerDownBottom,
  onClick,
  onDelete,
}: BlockProps) {
  const style = CATEGORY_STYLES[block.category];
  const h = Math.max(height - GAP_PX, 14);
  const oneLine = h < ONE_LINE_PX;
  const tiny = h < TINY_PX;
  const time = `${formatTimeLondon(block.start_utc)}–${formatTimeLondon(block.end_utc)}`;
  const StatusIcon = block.status in STATUS_ICON ? STATUS_ICON[block.status as keyof typeof STATUS_ICON] : null;
  const title = block.title || "Untitled";
  const overlaps = lanes > 1;
  const offset = (edge: "left" | "right", fraction: number) =>
    `calc(var(--block-${edge}) + (100% - var(--block-left) - var(--block-right)) * ${fraction} + 1px)`;
  const warning = overlaps && (
    <TriangleAlert aria-hidden className="h-3 w-3 shrink-0 text-amber-700" />
  );

  const statusClass =
    block.status === "done"
      ? "opacity-75"
      : block.status === "skipped"
        ? "hatched opacity-60"
        : block.status === "partial"
          ? "border-dashed"
          : block.status === "in_progress"
            ? `ring-2 ring-offset-1 ${style.ring}`
            : "";

  return (
    <div
      role="button"
      tabIndex={0}
      aria-pressed={selected}
      aria-label={`${title}, ${time}, ${CATEGORY_LABELS[block.category]}, ${STATUS_LABELS[block.status]}${overlaps ? ", schedule conflict" : ""}`}
      title={overlaps ? `${title} (${time}) overlaps another block` : undefined}
      className={`group absolute overflow-hidden rounded-md border text-left shadow-sm transition-colors touch-pan-y select-none focus-visible:z-10 ${inColumn ? "inset-x-0.5 [--block-left:2px] [--block-right:2px]" : "left-14 right-2 sm:right-3 [--block-left:3.5rem] [--block-right:0.5rem] sm:[--block-right:0.75rem]"} ${style.card} ${statusClass} ${selected ? "z-10 ring-2 ring-indigo-500" : ""} ${dimmed ? "!opacity-30" : ""}`}
      style={{
        top: top + GAP_PX / 2,
        height: h,
        left: overlaps ? offset("left", lane / lanes) : undefined,
        right: overlaps ? offset("right", (lanes - lane - 1) / lanes) : undefined,
      }}
      data-block=""
      data-testid={`block-${block.id}`}
      onPointerDown={(e) => {
        // Stop the press from bubbling to the grid's create-handler. The
        // dedicated resize handles also call stopPropagation in the parent,
        // but a press on the body or a child node still needs to be shielded
        // — otherwise an unintended create drag can fire on top of an
        // existing block.
        e.stopPropagation();
      }}
      onClick={(e) => {
        // Open edit on click anywhere on the block (including resize
        // handles' adjacent area, since pressing those starts a drag that
        // suppresses click in the browser). Inline × button stops
        // propagation so it doesn't trigger edit while deleting.
        e.stopPropagation();
        onClick();
      }}
      onKeyDown={(e) => {
        if (e.target !== e.currentTarget) return;
        if (e.key === "Enter" || e.key === " ") {
          e.preventDefault();
          onClick();
        }
      }}
    >
      <span aria-hidden className={`absolute inset-y-0 left-0 w-[3px] ${style.accent}`} />

      <div
        className={`h-full cursor-grab active:cursor-grabbing ${overlaps ? "pl-1.5 pr-1" : "pl-2.5 pr-7"} ${tiny ? "py-0" : oneLine ? "py-1" : "py-1.5"}`}
        data-testid={`block-body-${block.id}`}
        onPointerDown={onPointerDownBody}
      >
        {oneLine ? (
          <div
            className={`flex h-full items-center gap-1.5 ${tiny ? "text-[11px]" : "text-xs"} ${style.text}`}
          >
            {warning}
            {StatusIcon && <StatusIcon aria-hidden className={`h-3.5 w-3.5 shrink-0 ${style.subtext}`} />}
            <span className={`truncate font-medium ${block.status === "skipped" ? "line-through" : ""}`}>
              {title}
            </span>
            <span className={`tabular ${overlaps ? "min-w-0 shrink truncate" : "shrink-0"} ${style.subtext}`}>{time}</span>
          </div>
        ) : (
          <div className={`text-xs ${style.text}`}>
            <div className="flex items-start gap-1.5">
              {warning}
              {StatusIcon && (
                <StatusIcon aria-hidden className={`mt-px h-3.5 w-3.5 shrink-0 ${style.subtext}`} />
              )}
              <span
                className={`font-semibold leading-snug ${h > 64 ? "line-clamp-2" : "truncate"} ${block.status === "skipped" ? "line-through" : ""}`}
              >
                {title}
              </span>
            </div>
            <div className={`mt-0.5 truncate tabular ${style.subtext}`}>{time}</div>
            {block.notes && h > 96 && (
              <p className={`mt-1 line-clamp-2 text-[11px] leading-snug ${style.subtext}`}>{block.notes}</p>
            )}
          </div>
        )}
      </div>

      {block.linear_identifier && (
        <a
          className="absolute bottom-2 right-2 z-10 rounded bg-white/90 px-1 text-[10px] font-medium text-indigo-700 underline"
          href={`https://linear.app/issue/${encodeURIComponent(block.linear_identifier)}`}
          target="_blank"
          rel="noreferrer"
          onPointerDown={(e) => e.stopPropagation()}
          onClick={(e) => e.stopPropagation()}
        >
          {block.linear_identifier}
        </a>
      )}

      <button
        type="button"
        aria-label="Delete block"
        title="Delete block"
        className={`absolute right-1 z-10 flex items-center justify-center rounded transition hover:bg-white hover:text-red-600 ${tiny ? "top-1/2 -translate-y-1/2" : "top-1"} ${
          inColumn && !overlaps
            ? "h-6 w-6 bg-white/80 text-zinc-600"
            : "h-5 w-5 text-zinc-500 opacity-0 focus:opacity-100 group-hover:opacity-100 [@media(hover:none)]:hidden"
        }`}
        onPointerDown={(e) => e.stopPropagation()}
        onClick={(e) => {
          e.stopPropagation();
          onDelete(e);
        }}
      >
        <X className="h-3.5 w-3.5" aria-hidden />
      </button>

      <div className="absolute inset-x-0 top-0 h-2 cursor-ns-resize" onPointerDown={onPointerDownTop} />
      <div
        className="absolute inset-x-0 bottom-0 h-2 cursor-ns-resize"
        onPointerDown={onPointerDownBottom}
      >
        <span
          aria-hidden
          className="absolute bottom-0.5 left-1/2 h-1 w-6 -translate-x-1/2 rounded-full bg-black/15 opacity-0 transition group-hover:opacity-100"
        />
      </div>
    </div>
  );
}

export function GhostBlock({
  top,
  height,
  category = "shallow",
  inColumn = false,
  label,
  time,
}: {
  top: number;
  height: number;
  category?: BlockCategory;
  inColumn?: boolean;
  label?: string;
  time?: string;
}) {
  const style = CATEGORY_STYLES[category];
  return (
    <div
      className={`pointer-events-none absolute z-10 overflow-hidden rounded-md border-2 border-dashed opacity-80 ${inColumn ? "inset-x-0.5" : "left-14 right-2 sm:right-3"} ${style.card}`}
      style={{ top: top + GAP_PX / 2, height: Math.max(height - GAP_PX, 14) }}
      data-testid="ghost-block"
    >
      {label && <div className={`truncate px-1 text-xs ${style.text}`}>{label} {time}</div>}
    </div>
  );
}
