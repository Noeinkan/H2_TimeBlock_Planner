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
  /** Set by a real move/resize so the click that follows pointerup does not edit. */
  suppressClickRef: React.MutableRefObject<boolean>;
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
  suppressClickRef,
}: BlockProps) {
  const statusClass =
    block.status === "done"
      ? "opacity-60 line-through"
      : block.status === "skipped"
        ? "opacity-40"
        : block.status === "partial"
          ? "border-2 border-dashed border-white"
          : "";

  // 15-minute blocks are ~16px tall. Edge handles would cover the whole card
  // and make them impossible to move, so only offer resize when there is room.
  const showHandles = height >= 32;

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
        e.stopPropagation();
        if (suppressClickRef.current) {
          suppressClickRef.current = false;
          return;
        }
        onClick();
      }}
    >
      <button
        type="button"
        aria-label="Delete block"
        title="Delete block"
        // Visible on touch (no hover). On a pointer that can hover, stay out
        // of the way until hover or keyboard focus. z-20 keeps it above the
        // resize handles, which are painted later in the tree.
        className="absolute top-0.5 right-0.5 z-20 w-8 h-8 leading-none rounded-full bg-black/30 hover:bg-black/60 text-white text-base flex items-center justify-center opacity-100 [@media(hover:hover)]:opacity-0 [@media(hover:hover)]:group-hover:opacity-100 focus:opacity-100"
        onPointerDown={(e) => e.stopPropagation()}
        onClick={(e) => {
          e.stopPropagation();
          onDelete(e);
        }}
      >
        ×
      </button>
      {showHandles && (
        <div
          className="absolute inset-x-0 top-0 h-3 z-10 cursor-ns-resize"
          onPointerDown={onPointerDownTop}
        />
      )}
      <div
        className="h-full cursor-grab active:cursor-grabbing"
        onPointerDown={onPointerDownBody}
      >
        <div className="font-medium truncate pr-8">{block.title || "Untitled"}</div>
        <div className="opacity-80">
          {formatTimeLondon(block.start_utc)} – {formatTimeLondon(block.end_utc)}
        </div>
      </div>
      {showHandles && (
        <div
          className="absolute inset-x-0 bottom-0 h-3 z-10 cursor-ns-resize"
          onPointerDown={onPointerDownBottom}
        />
      )}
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
      style={{ top, height: Math.max(height, 0) }}
      data-testid="ghost-block"
    />
  );
}
