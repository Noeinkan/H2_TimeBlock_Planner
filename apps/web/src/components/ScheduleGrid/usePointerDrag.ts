import { useCallback, useEffect, useRef, useState } from "react";
import { SLOT_MINUTES, snapMinutes } from "./snap";

export type DragMode = "create" | "move" | "resize-top" | "resize-bottom" | null;

export interface DragState {
  mode: DragMode;
  pointerId: number;
  pointerType: string;
  startY: number;
  /** Live preview range. Move/resize always recompute this from the origins. */
  startMinutes: number;
  endMinutes: number;
  /** Press-time range. Must not be overwritten — deltas are totals, not steps. */
  originStartMinutes: number;
  originEndMinutes: number;
  anchorMinutes: number;
  maxDeltaPx: number;
  blockId?: number;
  /** False for a touch press on empty grid so a scroll does not draw a ghost. */
  preview: boolean;
}

interface UsePointerDragOptions {
  pxPerMin: number;
  onCreate?: (startMin: number, endMin: number) => void;
  onMove?: (blockId: number, startMin: number, endMin: number) => void;
  /**
   * Fired when the user pressed but did not drag more than CLICK_THRESHOLD_PX.
   * Only emitted for the "create" mode; move/resize are not click-eligible.
   * The anchor is the snapped start minute at the press point.
   */
  onClickAt?: (anchorMin: number) => void;
  yToMinutes: (y: number) => number;
  onTooShort?: (draggedMinutes: number) => void;
}

/** Pixel threshold below which a press-release is treated as a click, not a drag. */
const CLICK_THRESHOLD_PX = 4;
const DAY_START = 0;
const DAY_END = 24 * 60;

function clampMoveStart(start: number, duration: number): number {
  const maxStart = Math.max(DAY_START, DAY_END - duration);
  return Math.max(DAY_START, Math.min(start, maxStart));
}

function clampResizeStart(rawStart: number, end: number): number {
  const snapped = snapMinutes(rawStart);
  const maxStart = end - SLOT_MINUTES;
  return Math.max(DAY_START, Math.min(snapped, maxStart));
}

function clampResizeEnd(start: number, rawEnd: number): number {
  const snapped = snapMinutes(rawEnd);
  const minEnd = start + SLOT_MINUTES;
  return Math.min(DAY_END, Math.max(snapped, minEnd));
}

function clampCreate(start: number, end: number): { start: number; end: number } {
  let s = Math.max(DAY_START, start);
  let e = Math.min(DAY_END, end);
  if (e - s < SLOT_MINUTES) {
    if (s + SLOT_MINUTES <= DAY_END) e = s + SLOT_MINUTES;
    else s = e - SLOT_MINUTES;
  }
  return { start: s, end: e };
}

export function usePointerDrag({
  pxPerMin,
  onCreate,
  onMove,
  onClickAt,
  yToMinutes,
  onTooShort,
}: UsePointerDragOptions) {
  const [drag, setDrag] = useState<DragState | null>(null);
  // Mirror the latest drag state into a ref so event handlers attached at
  // mount time still see the freshly-scheduled drag when a press-release fires
  // before React commits the pointerdown update (matters in tests that
  // dispatch pointerdown + pointerup synchronously).
  const dragRef = useRef<DragState | null>(null);
  dragRef.current = drag;
  const containerRef = useRef<HTMLDivElement>(null);
  // Set when a move/resize actually dragged. The block click that follows
  // pointerup must not open the editor. Cleared on the next press.
  const suppressClickRef = useRef(false);

  const getLocalY = useCallback((clientY: number) => {
    const rect = containerRef.current?.getBoundingClientRect();
    if (!rect) return 0;
    return clientY - rect.top + (containerRef.current?.scrollTop ?? 0);
  }, []);

  const handlePointerDown = useCallback(
    (
      e: React.PointerEvent,
      mode: DragMode,
      blockId?: number,
      startMin?: number,
      endMin?: number
    ) => {
      if (!mode) return;
      // A new press belongs to a new gesture. The click from the previous
      // drag has already fired (or never will).
      suppressClickRef.current = false;
      const isTouchCreate = mode === "create" && e.pointerType === "touch";
      // preventDefault on touch-create would cancel scrolling the day.
      if (!isTouchCreate) e.preventDefault();
      // setPointerCapture exists in real browsers but not in older jsdom
      // versions used by our tests. Skip it for touch-create so the browser
      // can pan the grid.
      if (!isTouchCreate) {
        const ct = e.currentTarget as HTMLElement & {
          setPointerCapture?: (id: number) => void;
        };
        if (typeof ct.setPointerCapture === "function") {
          ct.setPointerCapture(e.pointerId);
        }
      }
      const y = getLocalY(e.clientY);
      const minutes = yToMinutes(y);
      const anchor = snapMinutes(minutes);
      const originStart = startMin ?? minutes;
      const originEnd = endMin ?? minutes + SLOT_MINUTES;
      const next: DragState =
        mode === "create"
          ? {
              mode,
              pointerId: e.pointerId,
              pointerType: e.pointerType ?? "mouse",
              startY: y,
              startMinutes: anchor,
              endMinutes: anchor + SLOT_MINUTES,
              originStartMinutes: anchor,
              originEndMinutes: anchor + SLOT_MINUTES,
              anchorMinutes: anchor,
              maxDeltaPx: 0,
              blockId,
              preview: !isTouchCreate,
            }
          : {
              mode,
              pointerId: e.pointerId,
              pointerType: e.pointerType ?? "mouse",
              startY: y,
              startMinutes: originStart,
              endMinutes: originEnd,
              originStartMinutes: originStart,
              originEndMinutes: originEnd,
              anchorMinutes: minutes,
              maxDeltaPx: 0,
              blockId,
              preview: true,
            };
      dragRef.current = next;
      setDrag(next);
    },
    [getLocalY, yToMinutes]
  );

  const handlePointerMove = useCallback(
    (e: React.PointerEvent) => {
      const dragSnap = dragRef.current;
      if (!dragSnap || dragSnap.pointerId !== e.pointerId) return;
      const current = dragSnap;
      const y = getLocalY(e.clientY);
      const rawDeltaMin = (y - current.startY) / pxPerMin;
      const rawDeltaPx = Math.abs(y - current.startY);
      const maxDeltaPx = Math.max(current.maxDeltaPx, rawDeltaPx);

      if (!current.preview) {
        const next = { ...current, maxDeltaPx };
        dragRef.current = next;
        setDrag(next);
        return;
      }

      if (current.mode === "create") {
        // Symmetric drag around the anchor minute. The anchor stays fixed so
        // later moves do not compound the snap.
        const pointerMinutes = current.anchorMinutes + rawDeltaMin;
        const clamped = clampCreate(
          snapMinutes(Math.min(current.anchorMinutes, pointerMinutes)),
          snapMinutes(Math.max(current.anchorMinutes, pointerMinutes)) + SLOT_MINUTES
        );
        const next = {
          ...current,
          startMinutes: clamped.start,
          endMinutes: clamped.end,
          maxDeltaPx,
        };
        dragRef.current = next;
        setDrag(next);
      } else if (current.mode === "move" && current.blockId != null) {
        const duration = current.originEndMinutes - current.originStartMinutes;
        // Always add the total delta to the original start. Writing the
        // snapped result back into the base made each pointermove drift.
        const newStart = clampMoveStart(
          snapMinutes(current.originStartMinutes + rawDeltaMin),
          duration
        );
        const next = {
          ...current,
          startMinutes: newStart,
          endMinutes: newStart + duration,
          maxDeltaPx,
        };
        dragRef.current = next;
        setDrag(next);
      } else if (current.mode === "resize-top") {
        const next = {
          ...current,
          startMinutes: clampResizeStart(
            current.originStartMinutes + rawDeltaMin,
            current.originEndMinutes
          ),
          endMinutes: current.originEndMinutes,
          maxDeltaPx,
        };
        dragRef.current = next;
        setDrag(next);
      } else if (current.mode === "resize-bottom") {
        const next = {
          ...current,
          startMinutes: current.originStartMinutes,
          endMinutes: clampResizeEnd(
            current.originStartMinutes,
            current.originEndMinutes + rawDeltaMin
          ),
          maxDeltaPx,
        };
        dragRef.current = next;
        setDrag(next);
      } else {
        const next = { ...current, maxDeltaPx };
        dragRef.current = next;
        setDrag(next);
      }
    },
    [getLocalY, pxPerMin]
  );

  const finishPointer = useCallback(
    (e: React.PointerEvent, commit: boolean) => {
      const dragSnap = dragRef.current;
      if (!dragSnap || dragSnap.pointerId !== e.pointerId) return;
      const current = dragSnap;
      dragRef.current = null;
      setDrag(null);
      if (!commit) return;

      const moved = current.maxDeltaPx >= CLICK_THRESHOLD_PX;

      // A finger on empty space scrolls the day. Only a tap creates a block.
      if (current.mode === "create" && current.pointerType === "touch") {
        if (!moved && onClickAt) onClickAt(current.anchorMinutes);
        return;
      }

      if (current.mode === "create" && !moved) {
        if (onClickAt) onClickAt(current.anchorMinutes);
        return;
      }

      if (
        (current.mode === "move" ||
          current.mode === "resize-top" ||
          current.mode === "resize-bottom") &&
        !moved
      ) {
        // Tap on a block opens the editor via click. Do not PATCH.
        return;
      }

      if (
        current.mode === "move" ||
        current.mode === "resize-top" ||
        current.mode === "resize-bottom"
      ) {
        suppressClickRef.current = true;
      }

      const duration = current.endMinutes - current.startMinutes;
      if (duration < SLOT_MINUTES) {
        const draggedFromAnchor =
          current.mode === "create"
            ? Math.abs(current.endMinutes - SLOT_MINUTES - current.anchorMinutes)
            : 0;
        if (onTooShort && draggedFromAnchor >= SLOT_MINUTES) {
          onTooShort(draggedFromAnchor);
        }
        return;
      }
      if (current.mode === "create" && onCreate) {
        onCreate(current.startMinutes, current.endMinutes);
      }
      if (
        (current.mode === "move" ||
          current.mode === "resize-top" ||
          current.mode === "resize-bottom") &&
        current.blockId &&
        onMove
      ) {
        if (
          current.startMinutes === current.originStartMinutes &&
          current.endMinutes === current.originEndMinutes
        ) {
          return;
        }
        onMove(current.blockId, current.startMinutes, current.endMinutes);
      }
    },
    [onCreate, onMove, onClickAt, onTooShort]
  );

  const handlePointerUp = useCallback(
    (e: React.PointerEvent) => {
      finishPointer(e, true);
    },
    [finishPointer]
  );

  const handlePointerCancel = useCallback(
    (e: React.PointerEvent) => {
      finishPointer(e, false);
    },
    [finishPointer]
  );

  // A touch scroll that does not deliver pointermove would otherwise look like
  // a tap and create a block when the finger lifts.
  useEffect(() => {
    const cancelTouchScroll = () => {
      const current = dragRef.current;
      if (current?.pointerType === "touch" && current.mode === "create") {
        dragRef.current = null;
        setDrag(null);
      }
    };
    const el = containerRef.current;
    el?.addEventListener("scroll", cancelTouchScroll, { passive: true });
    window.addEventListener("scroll", cancelTouchScroll, { passive: true });
    return () => {
      el?.removeEventListener("scroll", cancelTouchScroll);
      window.removeEventListener("scroll", cancelTouchScroll);
    };
  }, []);

  // Capture can be lost (scroll, OS gesture). Commit or cancel from window
  // so a gesture does not stay armed. A second delivery sees a null drag.
  useEffect(() => {
    const onUp = (e: PointerEvent) => {
      handlePointerUp(e as unknown as React.PointerEvent);
    };
    const onCancel = (e: PointerEvent) => {
      handlePointerCancel(e as unknown as React.PointerEvent);
    };
    window.addEventListener("pointerup", onUp);
    window.addEventListener("pointercancel", onCancel);
    return () => {
      window.removeEventListener("pointerup", onUp);
      window.removeEventListener("pointercancel", onCancel);
    };
  }, [handlePointerUp, handlePointerCancel]);

  return {
    drag,
    containerRef,
    suppressClickRef,
    handlePointerDown,
    handlePointerMove,
    handlePointerUp,
    handlePointerCancel,
  };
}
