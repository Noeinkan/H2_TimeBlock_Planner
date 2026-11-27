import { useCallback, useEffect, useRef, useState, type RefObject } from "react";
import { SLOT_MINUTES, clampMove, clampResize, snapMinutes } from "./snap";

export type DragMode = "create" | "move" | "resize-top" | "resize-bottom" | null;

export interface DragState {
  mode: DragMode;
  pointerId: number;
  startY: number;
  startX: number;
  startMinutes: number;
  endMinutes: number;
  /** Press-time range. Live start/end are the preview; math always uses these. */
  originStartMinutes: number;
  originEndMinutes: number;
  anchorMinutes: number;
  maxDeltaPx: number;
  blockId?: number;
  dayIndex: number;
  originDayIndex: number;
}

interface UsePointerDragOptions {
  pxPerMin: number;
  onCreate?: (startMin: number, endMin: number, dayIndex: number) => void;
  onMove?: (blockId: number, startMin: number, endMin: number, dayIndex: number) => void;
  /**
   * Fired when the user pressed but did not drag more than CLICK_THRESHOLD_PX.
   * Only emitted for the "create" mode; move/resize are not click-eligible.
   * The anchor is the snapped start minute at the press point.
   */
  onClickAt?: (anchorMin: number, dayIndex: number) => void;
  yToMinutes: (y: number) => number;
  onTooShort?: (draggedMinutes: number) => void;
  /** Inclusive minute bounds of the visible grid. Omit to leave times unclamped. */
  bounds?: { min: number; max: number };
  /** Map clientX to a day column. Called only when clientX is a real number. */
  resolveDayIndex?: (clientX: number) => number;
  /**
   * Element whose top is minute 0 of the grid. Pointer y is measured against
   * this box so a sticky day header inside the scroller does not shift times.
   */
  contentRef?: RefObject<HTMLElement | null>;
}

/** Pixel threshold below which a press-release is treated as a click, not a drag. */
const CLICK_THRESHOLD_PX = 4;

/** Hold this long on a touch pointer before the gesture becomes a drag. */
export const LONG_PRESS_MS = 380;

/** Moving farther than this before the hold completes cancels the drag so the page can scroll. */
export const SCROLL_CANCEL_PX = 10;

interface PendingTouch {
  pointerId: number;
  clientX: number;
  clientY: number;
  mode: DragMode;
  anchorMinutes: number;
  dayIndex: number;
  timer: number;
  begin: () => void;
}

export function usePointerDrag({
  pxPerMin,
  onCreate,
  onMove,
  onClickAt,
  yToMinutes,
  onTooShort,
  bounds,
  resolveDayIndex,
  contentRef,
}: UsePointerDragOptions) {
  const [drag, setDrag] = useState<DragState | null>(null);
  // Mirror the latest drag state into a ref so event handlers attached at
  // mount time still see the freshly-scheduled drag when a press-release fires
  // before React commits the pointerdown update (matters in tests that
  // dispatch pointerdown + pointerup synchronously).
  const dragRef = useRef<DragState | null>(null);
  dragRef.current = drag;
  const containerRef = useRef<HTMLDivElement>(null);
  const pendingRef = useRef<PendingTouch | null>(null);
  const suppressClickRef = useRef(false);

  const clearPending = useCallback(() => {
    const pending = pendingRef.current;
    if (!pending) return;
    window.clearTimeout(pending.timer);
    pendingRef.current = null;
  }, []);

  useEffect(() => () => clearPending(), [clearPending]);

  // Once a touch drag is picked up, freeze page scroll for the rest of the gesture.
  useEffect(() => {
    if (!drag) return;
    const prevOverflow = document.body.style.overflow;
    const prevTouch = document.documentElement.style.touchAction;
    document.body.style.overflow = "hidden";
    document.documentElement.style.touchAction = "none";
    const stop = (e: TouchEvent) => {
      if (e.cancelable) e.preventDefault();
    };
    document.addEventListener("touchmove", stop, { passive: false });
    return () => {
      document.body.style.overflow = prevOverflow;
      document.documentElement.style.touchAction = prevTouch;
      document.removeEventListener("touchmove", stop);
    };
  }, [drag]);

  const getLocalY = useCallback(
    (clientY: number) => {
      const content = contentRef?.current;
      if (content) {
        const rect = content.getBoundingClientRect();
        return clientY - rect.top;
      }
      const rect = containerRef.current?.getBoundingClientRect();
      if (!rect) return 0;
      return clientY - rect.top + (containerRef.current?.scrollTop ?? 0);
    },
    [contentRef]
  );

  const applyBounds = useCallback(
    (mode: DragMode, start: number, end: number): [number, number] => {
      if (!bounds) return [start, end];
      if (mode === "move") return clampMove(start, end, bounds.min, bounds.max);
      return clampResize(start, end, bounds.min, bounds.max);
    },
    [bounds]
  );

  const handlePointerDown = useCallback(
    (
      e: React.PointerEvent,
      mode: DragMode,
      blockId?: number,
      startMin?: number,
      endMin?: number,
      originDayIndex?: number
    ) => {
      if (!mode) return;
      clearPending();

      const y = getLocalY(e.clientY);
      const startX = Number.isFinite(e.clientX) ? e.clientX : 0;
      const minutes = yToMinutes(y);
      const fromPointer = Number.isFinite(e.clientX)
        ? resolveDayIndex?.(e.clientX)
        : undefined;
      const dayIndex = originDayIndex ?? fromPointer ?? 0;
      const captureEl = e.currentTarget as HTMLElement & {
        setPointerCapture?: (id: number) => void;
      };

      const begin = () => {
        const anchor = snapMinutes(minutes);
        const originStart = startMin ?? anchor;
        const originEnd = endMin ?? anchor + SLOT_MINUTES;
        const next: DragState =
          mode === "create"
            ? {
                mode,
                pointerId: e.pointerId,
                startY: y,
                startX,
                startMinutes: anchor,
                endMinutes: anchor + SLOT_MINUTES,
                originStartMinutes: anchor,
                originEndMinutes: anchor + SLOT_MINUTES,
                anchorMinutes: anchor,
                maxDeltaPx: 0,
                blockId,
                dayIndex,
                originDayIndex: dayIndex,
              }
            : {
                mode,
                pointerId: e.pointerId,
                startY: y,
                startX,
                startMinutes: originStart,
                endMinutes: originEnd,
                originStartMinutes: originStart,
                originEndMinutes: originEnd,
                anchorMinutes: minutes,
                maxDeltaPx: 0,
                blockId,
                dayIndex,
                originDayIndex: dayIndex,
              };
        dragRef.current = next;
        setDrag(next);
        if (typeof captureEl.setPointerCapture === "function") {
          try {
            captureEl.setPointerCapture(e.pointerId);
          } catch {
            /* pointer already released */
          }
        }
      };

      // Touch: wait to pick up so a swipe can scroll. Mouse: drag immediately.
      if (e.pointerType === "touch") {
        const pending: PendingTouch = {
          pointerId: e.pointerId,
          clientX: startX,
          clientY: e.clientY,
          mode,
          anchorMinutes: snapMinutes(minutes),
          dayIndex,
          timer: 0,
          begin,
        };
        pending.timer = window.setTimeout(() => {
          if (pendingRef.current !== pending) return;
          pendingRef.current = null;
          begin();
        }, LONG_PRESS_MS);
        pendingRef.current = pending;
        return;
      }

      begin();
    },
    [clearPending, getLocalY, resolveDayIndex, yToMinutes]
  );

  const handlePointerMove = useCallback(
    (e: React.PointerEvent) => {
      const pending = pendingRef.current;
      if (pending && pending.pointerId === e.pointerId && !dragRef.current) {
        const clientX = Number.isFinite(e.clientX) ? e.clientX : pending.clientX;
        const dist = Math.hypot(e.clientY - pending.clientY, clientX - pending.clientX);
        if (dist > SCROLL_CANCEL_PX) clearPending();
        return;
      }

      const dragSnap = dragRef.current;
      if (!dragSnap || dragSnap.pointerId !== e.pointerId) return;
      const current = dragSnap;
      const y = getLocalY(e.clientY);
      const clientX = Number.isFinite(e.clientX) ? e.clientX : current.startX;
      const rawDeltaMin = (y - current.startY) / pxPerMin;
      const rawDeltaPx = Math.hypot(y - current.startY, clientX - current.startX);
      const maxDeltaPx = Math.max(current.maxDeltaPx, rawDeltaPx);
      const nextDay =
        current.mode === "resize-top" || current.mode === "resize-bottom"
          ? current.originDayIndex
          : Number.isFinite(e.clientX) && resolveDayIndex
            ? resolveDayIndex(e.clientX)
            : current.dayIndex;

      if (current.mode === "create") {
        const cursor = current.anchorMinutes + rawDeltaMin;
        const start = snapMinutes(Math.min(current.anchorMinutes, cursor));
        const end = snapMinutes(Math.max(current.anchorMinutes, cursor)) + SLOT_MINUTES;
        const [startMinutes, endMinutes] = applyBounds("create", start, end);
        const next = { ...current, startMinutes, endMinutes, dayIndex: nextDay, maxDeltaPx };
        dragRef.current = next;
        setDrag(next);
      } else if (current.mode === "move" && current.blockId != null) {
        const duration = current.originEndMinutes - current.originStartMinutes;
        const newStart = snapMinutes(current.originStartMinutes + rawDeltaMin);
        const [startMinutes, endMinutes] = applyBounds(
          "move",
          newStart,
          newStart + duration
        );
        const next = { ...current, startMinutes, endMinutes, dayIndex: nextDay, maxDeltaPx };
        dragRef.current = next;
        setDrag(next);
      } else if (current.mode === "resize-top") {
        const snapped = snapMinutes(current.originStartMinutes + rawDeltaMin);
        const [startMinutes, endMinutes] = applyBounds(
          "resize-top",
          snapped,
          current.originEndMinutes
        );
        const next = { ...current, startMinutes, endMinutes, dayIndex: nextDay, maxDeltaPx };
        dragRef.current = next;
        setDrag(next);
      } else if (current.mode === "resize-bottom") {
        const snapped = snapMinutes(current.originEndMinutes + rawDeltaMin);
        const [startMinutes, endMinutes] = applyBounds(
          "resize-bottom",
          current.originStartMinutes,
          snapped
        );
        const next = { ...current, startMinutes, endMinutes, dayIndex: nextDay, maxDeltaPx };
        dragRef.current = next;
        setDrag(next);
      } else {
        const next = { ...current, dayIndex: nextDay, maxDeltaPx };
        dragRef.current = next;
        setDrag(next);
      }
    },
    [applyBounds, clearPending, getLocalY, pxPerMin, resolveDayIndex]
  );

  const finishPointer = useCallback(
    (pointerId: number, commit: boolean) => {
      const pending = pendingRef.current;
      if (pending && pending.pointerId === pointerId && !dragRef.current) {
        const { mode, anchorMinutes, dayIndex } = pending;
        clearPending();
        // A touch tap on empty space creates a block. A tap on a block falls
        // through to the click handler so the editor can open.
        if (commit && mode === "create" && onClickAt) onClickAt(anchorMinutes, dayIndex);
        return;
      }

      const dragSnap = dragRef.current;
      if (!dragSnap || dragSnap.pointerId !== pointerId) return;
      const {
        mode,
        startMinutes,
        endMinutes,
        blockId,
        anchorMinutes,
        maxDeltaPx,
        dayIndex,
        originStartMinutes,
        originEndMinutes,
        originDayIndex,
      } = dragSnap;
      dragRef.current = null;
      setDrag(null);
      if (!commit) return;

      if (maxDeltaPx >= CLICK_THRESHOLD_PX) suppressClickRef.current = true;

      if (mode === "create" && maxDeltaPx < CLICK_THRESHOLD_PX) {
        if (onClickAt) onClickAt(anchorMinutes, dayIndex);
        return;
      }

      if (
        (mode === "move" || mode === "resize-top" || mode === "resize-bottom") &&
        maxDeltaPx < CLICK_THRESHOLD_PX
      ) {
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
      if (
        mode !== "create" &&
        startMinutes === originStartMinutes &&
        endMinutes === originEndMinutes &&
        dayIndex === originDayIndex
      ) {
        return;
      }
      if (mode === "create" && onCreate) onCreate(startMinutes, endMinutes, dayIndex);
      if (
        (mode === "move" || mode === "resize-top" || mode === "resize-bottom") &&
        blockId &&
        onMove
      ) {
        onMove(blockId, startMinutes, endMinutes, dayIndex);
      }
    },
    [clearPending, onClickAt, onCreate, onMove, onTooShort]
  );

  const handlePointerUp = useCallback(
    (e: React.PointerEvent) => {
      finishPointer(e.pointerId, true);
    },
    [finishPointer]
  );

  const handlePointerCancel = useCallback(
    (e: React.PointerEvent) => {
      finishPointer(e.pointerId, false);
    },
    [finishPointer]
  );

  const consumeSuppressedClick = useCallback(() => {
    if (!suppressClickRef.current) return false;
    suppressClickRef.current = false;
    return true;
  }, []);

  return {
    drag,
    containerRef,
    localY: getLocalY,
    handlePointerDown,
    handlePointerMove,
    handlePointerUp,
    handlePointerCancel,
    consumeSuppressedClick,
  };
}
