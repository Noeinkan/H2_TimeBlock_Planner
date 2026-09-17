import { useCallback, useRef, useState } from "react";
import { SLOT_MINUTES, snapMinutes } from "./snap";

export type DragMode = "create" | "move" | "resize-top" | "resize-bottom" | null;

export interface DragState {
  mode: DragMode;
  pointerId: number;
  startY: number;
  startMinutes: number;
  endMinutes: number;
  anchorMinutes: number;
  maxDeltaPx: number;
  blockId?: number;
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
      e.preventDefault();
      // setPointerCapture exists in real browsers but not in older jsdom
      // versions used by our tests. Guard so test failures aren't masked by
      // an unrelated MissingMethodError.
      const ct = e.currentTarget as HTMLElement & {
        setPointerCapture?: (id: number) => void;
      };
      if (typeof ct.setPointerCapture === "function") {
        ct.setPointerCapture(e.pointerId);
      }
      const y = getLocalY(e.clientY);
      const minutes = yToMinutes(y);
      const anchor = snapMinutes(minutes);
      const next: DragState =
        mode === "create"
          ? {
              mode,
              pointerId: e.pointerId,
              startY: y,
              startMinutes: anchor,
              endMinutes: anchor + SLOT_MINUTES,
              anchorMinutes: anchor,
              maxDeltaPx: 0,
              blockId,
            }
          : {
              mode,
              pointerId: e.pointerId,
              startY: y,
              startMinutes: startMin ?? minutes,
              endMinutes: endMin ?? minutes + SLOT_MINUTES,
              anchorMinutes: minutes,
              maxDeltaPx: 0,
              blockId,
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
      const drag = dragSnap;
      const y = getLocalY(e.clientY);
      const rawDeltaMin = (y - drag.startY) / pxPerMin;
      const rawDeltaPx = Math.abs(y - drag.startY);
      const maxDeltaPx = Math.max(drag.maxDeltaPx, rawDeltaPx);

      if (drag.mode === "create") {
        // Symmetric drag around the anchor minute. We snap the sum so that
        // an already-snapped anchor stays put when rawDeltaMin rounds to
        // zero, and an unaligned press lands cleanly on a 15-min grid line.
        const current = drag.anchorMinutes + rawDeltaMin;
        const start = snapMinutes(Math.min(drag.anchorMinutes, current));
        const end = snapMinutes(Math.max(drag.anchorMinutes, current)) + SLOT_MINUTES;
        const next = { ...drag, startMinutes: start, endMinutes: end, maxDeltaPx };
        dragRef.current = next;
        setDrag(next);
      } else if (drag.mode === "move" && drag.blockId != null) {
        const duration = drag.endMinutes - drag.startMinutes;
        // Snap the *sum* once. startMinutes is already slot-aligned, so
        // pre-snap'ing the delta and adding it would re-round and drift
        // (e.g. startMinutes=540 + snap(7)=15 → 555; with raw addition we
        // get 540+7=547 → snap=540, matching the user's intent).
        const newStart = snapMinutes(drag.startMinutes + rawDeltaMin);
        const next = {
          ...drag,
          startMinutes: newStart,
          endMinutes: newStart + duration,
          maxDeltaPx,
        };
        dragRef.current = next;
        setDrag(next);
      } else if (drag.mode === "resize-top") {
        const next = {
          ...drag,
          startMinutes: snapMinutes(drag.startMinutes + rawDeltaMin),
          maxDeltaPx,
        };
        dragRef.current = next;
        setDrag(next);
      } else if (drag.mode === "resize-bottom") {
        const next = {
          ...drag,
          endMinutes: snapMinutes(drag.endMinutes + rawDeltaMin),
          maxDeltaPx,
        };
        dragRef.current = next;
        setDrag(next);
      } else {
        const next = { ...drag, maxDeltaPx };
        dragRef.current = next;
        setDrag(next);
      }
    },
    [getLocalY, pxPerMin]
  );

  const handlePointerUp = useCallback(
    (e: React.PointerEvent) => {
      // Read from the ref so we see the latest scheduled drag even if the
      // pointerdown's setDrag(...) hasn't been committed yet (matters when
      // tests dispatch pointerdown+pointerup synchronously).
      const dragSnap = dragRef.current;
      if (!dragSnap || dragSnap.pointerId !== e.pointerId) return;
      const { mode, startMinutes, endMinutes, blockId, anchorMinutes, maxDeltaPx } = dragSnap;
      dragRef.current = null;
      setDrag(null);

      // Click-without-drag: treat as a click to create a default block at the
      // anchor. Move/resize never emit a click — those need an actual drag.
      if (mode === "create" && maxDeltaPx < CLICK_THRESHOLD_PX) {
        if (onClickAt) onClickAt(anchorMinutes);
        return;
      }

      const duration = endMinutes - startMinutes;
      if (duration < SLOT_MINUTES) {
        const draggedFromAnchor =
          mode === "create" ? Math.abs(endMinutes - SLOT_MINUTES - anchorMinutes) : 0;
        if (onTooShort && draggedFromAnchor >= SLOT_MINUTES) {
          onTooShort(draggedFromAnchor);
        }
        return;
      }
      if (mode === "create" && onCreate) onCreate(startMinutes, endMinutes);
      if (
        (mode === "move" || mode === "resize-top" || mode === "resize-bottom") &&
        blockId &&
        onMove
      ) {
        onMove(blockId, startMinutes, endMinutes);
      }
    },
    [onCreate, onMove, onClickAt, onTooShort]
  );

  // The browser cancels the pointer when it takes over the gesture (a touch
  // that turns into a scroll, a system dialog). Without a reset the ghost
  // block would stay stuck on the grid.
  const handlePointerCancel = useCallback((e: React.PointerEvent) => {
    if (dragRef.current?.pointerId !== e.pointerId) return;
    dragRef.current = null;
    setDrag(null);
  }, []);

  return {
    drag,
    containerRef,
    localY: getLocalY,
    handlePointerDown,
    handlePointerMove,
    handlePointerUp,
    handlePointerCancel,
  };
}
