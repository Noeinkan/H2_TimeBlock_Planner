import type { Block, BlockCategory } from "../../types";
import { CATEGORY_COLORS } from "../../types";
import { formatTimeLondon } from "../../lib/tz";

interface BlockProps {
  block: Block;
  top: number;
  height: number;
  onPointerDownBody: (e: React.PointerEvent) => void;
  onPointerDownTop: (e: React.PointerEvent) => void;
  onPointerDownBottom: (e: React.PointerEvent) => void;
  onClick: () => void;
  /** Triggered when the user clicks the inline × button (top-right). */
  onDelete: (e: React.MouseEvent) => void;
}

export function BlockCard({
  block,
  top,
  height,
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

  return (
    <div
      className={`absolute left-14 right-2 rounded-md px-2 py-1 text-xs text-white shadow ${CATEGORY_COLORS[block.category]} ${statusClass} touch-none group`}
      style={{ top, height: Math.max(height, 12) }}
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
    >
      <button
        type="button"
        aria-label="Delete block"
        title="Delete block"
        // The × is hidden until hover so it doesn't crowd short blocks; it
        // sits absolutely in the top-right corner so it never overlaps text.
        className="absolute top-0.5 right-0.5 w-5 h-5 leading-none rounded-full bg-black/30 hover:bg-black/60 text-white text-sm flex items-center justify-center opacity-0 group-hover:opacity-100 focus:opacity-100"
        onPointerDown={(e) => e.stopPropagation()}
        onClick={(e) => {
          e.stopPropagation();
          onDelete(e);
        }}
      >
        ×
      </button>
      <div
        className="absolute inset-x-0 top-0 h-2 cursor-ns-resize"
        onPointerDown={onPointerDownTop}
      />
      <div
        className="h-full cursor-grab active:cursor-grabbing"
        onPointerDown={onPointerDownBody}
      >
        <div className="font-medium truncate pr-5">{block.title || "Untitled"}</div>
        <div className="opacity-80">
          {formatTimeLondon(block.start_utc)} – {formatTimeLondon(block.end_utc)}
        </div>
      </div>
      <div
        className="absolute inset-x-0 bottom-0 h-2 cursor-ns-resize"
        onPointerDown={onPointerDownBottom}
      />
    </div>
  );
}

export function GhostBlock({
  top,
  height,
  category = "shallow",
}: {
  top: number;
  height: number;
  category?: BlockCategory;
}) {
  return (
    <div
      className={`absolute left-14 right-2 rounded-md border-2 border-dashed border-stone-400 opacity-60 ${CATEGORY_COLORS[category]}`}
      style={{ top, height }}
      data-testid="ghost-block"
    />
  );
}
