import type { Block, BlockCategory } from "../../types";
import { CATEGORY_COLORS } from "../../types";
import { formatTimeLondon } from "../../lib/tz";

interface BlockProps {
  block: Block;
  top: number;
  height: number;
  selected?: boolean;
  dimmed?: boolean;
  onPointerDownBody: (e: React.PointerEvent) => void;
  onPointerDownTop: (e: React.PointerEvent) => void;
  onPointerDownBottom: (e: React.PointerEvent) => void;
  onClick: () => void;
  /** Triggered when the user clicks the inline × button. */
  onDelete: (e: React.MouseEvent) => void;
}

export function BlockCard({
  block,
  top,
  height,
  selected = false,
  dimmed = false,
  onPointerDownBody,
  onPointerDownTop,
  onPointerDownBottom,
  onClick,
  onDelete,
}: BlockProps) {
  const statusClass =
    block.status === "done"
      ? "opacity-60 line-through"
      : block.status === "skipped"
        ? "opacity-40"
        : block.status === "partial"
          ? "border-2 border-dashed border-white"
          : "";
  const box = Math.max(height, 16);
  // Short blocks keep a thin edge so the middle stays grabbable.
  const handlePx = box < 48 ? 8 : 16;
  const deleteClass = box < 56 ? "w-10 h-10 text-lg" : "w-11 h-11 text-xl";

  return (
    <div
      role="button"
      tabIndex={0}
      aria-pressed={selected}
      aria-label={`${block.title || "Untitled"}, ${formatTimeLondon(block.start_utc)} to ${formatTimeLondon(block.end_utc)}`}
      className={`absolute left-0.5 right-0.5 rounded-md px-1.5 py-0.5 pr-11 text-xs text-white shadow select-none touch-pan-y [-webkit-touch-callout:none] ${CATEGORY_COLORS[block.category]} ${statusClass} ${
        selected ? "ring-2 ring-stone-900 ring-offset-1 z-20" : "z-10"
      } ${dimmed ? "opacity-30" : ""}`}
      style={{ top, height: box }}
      data-block=""
      data-testid={`block-${block.id}`}
      onPointerDown={(e) => {
        // Keep the press off the grid's create handler.
        e.stopPropagation();
      }}
      onContextMenu={(e) => e.preventDefault()}
      onClick={(e) => {
        e.stopPropagation();
        onClick();
      }}
    >
      <button
        type="button"
        aria-label="Delete block"
        title="Delete block"
        className={`absolute top-0.5 right-0.5 z-30 ${deleteClass} leading-none rounded-full bg-black/45 hover:bg-black/70 text-white flex items-center justify-center`}
        onPointerDown={(e) => e.stopPropagation()}
        onClick={(e) => {
          e.stopPropagation();
          onDelete(e);
        }}
      >
        ×
      </button>
      <div
        className="h-full cursor-grab active:cursor-grabbing"
        data-testid={`block-body-${block.id}`}
        onPointerDown={onPointerDownBody}
      >
        <div className="font-medium truncate">{block.title || "Untitled"}</div>
        {block.linear_identifier && (
          <a
            href={`https://linear.app/issue/${block.linear_identifier}`}
            target="_blank"
            rel="noreferrer"
            className="underline opacity-90"
            onPointerDown={(event) => event.stopPropagation()}
            onClick={(event) => event.stopPropagation()}
          >
            {block.linear_identifier}
          </a>
        )}
        {box >= 32 && (
          <div className="opacity-80 truncate">
            {formatTimeLondon(block.start_utc)} – {formatTimeLondon(block.end_utc)}
          </div>
        )}
      </div>
      <div
        className="absolute inset-x-0 top-0 z-20 cursor-ns-resize"
        style={{ height: handlePx }}
        data-resize="start"
        onPointerDown={onPointerDownTop}
      />
      <div
        className="absolute inset-x-0 bottom-0 z-20 cursor-ns-resize"
        style={{ height: handlePx }}
        data-resize="end"
        onPointerDown={onPointerDownBottom}
      />
    </div>
  );
}

export function GhostBlock({
  top,
  height,
  category = "shallow",
  label,
  time,
}: {
  top: number;
  height: number;
  category?: BlockCategory;
  label?: string;
  time?: string;
}) {
  return (
    <div
      className={`absolute left-0.5 right-0.5 z-30 rounded-md border-2 border-white px-1.5 py-0.5 text-xs text-white shadow-xl ring-2 ring-stone-900/50 pointer-events-none ${CATEGORY_COLORS[category]}`}
      style={{ top, height: Math.max(height, 12) }}
      data-testid="ghost-block"
    >
      {label && <div className="font-medium truncate">{label}</div>}
      {time && <div className="opacity-90 truncate">{time}</div>}
    </div>
  );
}
