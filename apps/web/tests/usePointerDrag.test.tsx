import { describe, expect, it, vi } from "vitest";
import { renderHook, act } from "@testing-library/react";
import { usePointerDrag } from "../src/components/ScheduleGrid/usePointerDrag";

/**
 * The hook reads `containerRef.current.getBoundingClientRect()` and
 * `containerRef.current.scrollTop` to translate clientY to a localY. jsdom
 * returns zero rect for unattached elements, so a no-op ref makes every
 * pointer press land at localY=0 and no deltas register. We install a stub
 * that calibrates to the first clientY so the test's anchor matches what
 * we'd expect from `yToMinutes = 300 + y`: clientY=100 → localY=0 → 300min.
 */
function installContainerRef(
  resultRef: { current: ReturnType<typeof usePointerDrag> },
  offsetY = 100
) {
  const stub = {
    scrollTop: 0,
    getBoundingClientRect: () =>
      ({
        top: offsetY,
        left: 0,
        right: 0,
        bottom: 0,
        width: 0,
        height: 0,
        x: 0,
        y: offsetY,
        toJSON: () => ({}),
      }) as DOMRect,
  } as unknown as HTMLDivElement;
  (
    resultRef as unknown as {
      current: { containerRef: { current: HTMLDivElement | null } };
    }
  ).current.containerRef.current = stub;
}

function setup(opts: Partial<Parameters<typeof usePointerDrag>[0]> = {}) {
  const onCreate = vi.fn();
  const onMove = vi.fn();
  const onTooShort = vi.fn();
  const onClickAt = vi.fn();
  const yToMinutes = (y: number) => 300 + y; // 1 px = 1 min
  const { result } = renderHook(() =>
    usePointerDrag({
      pxPerMin: 1,
      yToMinutes,
      onCreate,
      onMove,
      onTooShort,
      onClickAt,
      ...opts,
    })
  );
  // Hack: install a container ref so getLocalY yields real deltas.
  installContainerRef(result);
  const down = (clientY: number, pointerId = 1) =>
    ({
      preventDefault: vi.fn(),
      pointerId,
      clientY,
      currentTarget: { setPointerCapture: vi.fn() },
    } as unknown as React.PointerEvent);
  return { onCreate, onMove, onTooShort, onClickAt, result, down };
}

describe("usePointerDrag", () => {
  it("fires onClickAt for a press-release without drag (no create)", () => {
    const { result, onCreate, onClickAt, down } = setup();

    act(() => {
      result.current.handlePointerDown(down(100), "create");
    });
    act(() => {
      result.current.handlePointerUp({
        pointerId: 1,
      } as unknown as React.PointerEvent);
    });

    expect(onClickAt).toHaveBeenCalledTimes(1);
    expect(onClickAt).toHaveBeenCalledWith(300, 0);
    expect(onCreate).not.toHaveBeenCalled();
  });

  it("fires onCreate for a drag above the click threshold", () => {
    const { result, onCreate, onClickAt, down } = setup();

    act(() => {
      result.current.handlePointerDown(down(100), "create");
    });
    act(() => {
      result.current.handlePointerMove({
        pointerId: 1,
        clientY: 130,
      } as unknown as React.PointerEvent);
    });
    act(() => {
      result.current.handlePointerUp({
        pointerId: 1,
      } as unknown as React.PointerEvent);
    });

    expect(onCreate).toHaveBeenCalledTimes(1);
    expect(onClickAt).not.toHaveBeenCalled();
  });

  it("fires onClickAt on a 3px nudge (below 4px threshold)", () => {
    const { result, onCreate, onClickAt, down } = setup();

    act(() => {
      result.current.handlePointerDown(down(100), "create");
    });
    act(() => {
      result.current.handlePointerMove({
        pointerId: 1,
        clientY: 103,
      } as unknown as React.PointerEvent);
    });
    act(() => {
      result.current.handlePointerUp({
        pointerId: 1,
      } as unknown as React.PointerEvent);
    });

    expect(onClickAt).toHaveBeenCalledTimes(1);
    expect(onCreate).not.toHaveBeenCalled();
  });

  it("creates a 1-slot block when dragging upward from the press point", () => {
    const { result, onCreate, down } = setup();

    act(() => {
      result.current.handlePointerDown(down(100), "create");
    });
    act(() => {
      result.current.handlePointerMove({
        pointerId: 1,
        clientY: 70,
      } as unknown as React.PointerEvent);
    });
    act(() => {
      result.current.handlePointerUp({
        pointerId: 1,
      } as unknown as React.PointerEvent);
    });

    expect(onCreate).toHaveBeenCalledTimes(1);
    const [startMin, endMin] = onCreate.mock.calls[0];
    expect(endMin - startMin).toBeGreaterThanOrEqual(15);
  });

  it("renders the ghost block symmetrically around the anchor during an upward drag", () => {
    const { result, down } = setup();

    act(() => {
      result.current.handlePointerDown(down(100), "create");
    });
    act(() => {
      result.current.handlePointerMove({
        pointerId: 1,
        clientY: 70,
      } as unknown as React.PointerEvent);
    });

    expect(result.current.drag).not.toBeNull();
    const { startMinutes, endMinutes, anchorMinutes } = result.current.drag!;
    expect(anchorMinutes).toBe(300);
    expect(startMinutes).toBeLessThanOrEqual(anchorMinutes);
    expect(endMinutes).toBeGreaterThanOrEqual(anchorMinutes);
    expect(endMinutes - startMinutes).toBeGreaterThanOrEqual(15);
  });

  it("creates a 1-slot block from a sub-slot drag (8px upward drag)", () => {
    const { result, onTooShort, onCreate, down } = setup();

    act(() => {
      result.current.handlePointerDown(down(100), "create");
    });
    act(() => {
      result.current.handlePointerMove({
        pointerId: 1,
        clientY: 92,
      } as unknown as React.PointerEvent);
    });
    act(() => {
      result.current.handlePointerUp({
        pointerId: 1,
      } as unknown as React.PointerEvent);
    });

    expect(onCreate).toHaveBeenCalledTimes(1);
    expect(onTooShort).not.toHaveBeenCalled();
  });

  it("move mode: drags the block by raw delta (no double-snap drift)", () => {
    const { result, onMove, down } = setup();

    // Pretend a 30-min block lives at minutes 540-570. Press inside it at 545.
    // Drag down by 20 raw minutes. startMinutes=540 is slot-aligned, the
    // sum 540+20 lands between two slots (560 is not a multiple of 15), and
    // the snap rounds to the nearest 15-min mark, which is 555. The
    // important property is the no-double-snap drift: under the old code
    // (snap-delta + snap-sum) the result drifted one slot further to 540.
    act(() => {
      result.current.handlePointerDown(down(245), "move", 7, 540, 570);
    });
    act(() => {
      result.current.handlePointerMove({
        pointerId: 1,
        clientY: 265,
      } as unknown as React.PointerEvent);
    });
    act(() => {
      result.current.handlePointerUp({
        pointerId: 1,
      } as unknown as React.PointerEvent);
    });

    expect(onMove).toHaveBeenCalledTimes(1);
    const [, newStart, newEnd] = onMove.mock.calls[0];
    expect(newStart).toBe(555);
    expect(newEnd).toBe(585);
  });

  it("move mode: snaps only the sum, not the delta", () => {
    const { result, onMove, down } = setup();

    // A press at minute 540 (slot-aligned). A drag of 30 raw minutes (a
    // multiple of 15) lands perfectly on 570. With the old "snap the delta
    // then snap the sum" code, drag of 7 minutes would have over-rounded;
    // the single-snap approach produces 540 + rawDelta = the real position.
    act(() => {
      result.current.handlePointerDown(down(240), "move", 7, 540, 570);
    });
    act(() => {
      result.current.handlePointerMove({
        pointerId: 1,
        clientY: 270,
      } as unknown as React.PointerEvent);
    });
    act(() => {
      result.current.handlePointerUp({
        pointerId: 1,
      } as unknown as React.PointerEvent);
    });

    expect(onMove).toHaveBeenCalledTimes(1);
    const [, newStart, newEnd] = onMove.mock.calls[0];
    // 540 + 30 = 570; exact multiple of 15, so snap(570) = 570.
    expect(newStart).toBe(570);
    expect(newEnd).toBe(600);
  });

  it("resize-bottom: snaps only the new end to the slot grid", () => {
    const { result, onMove, down } = setup();
    // Block at 540-570; resize bottom down by 25 raw minutes → end=595 →
    // snap to nearest 15 = 600.
    act(() => {
      result.current.handlePointerDown(down(270), "resize-bottom", 7, 540, 570);
    });
    act(() => {
      result.current.handlePointerMove({
        pointerId: 1,
        clientY: 295,
      } as unknown as React.PointerEvent);
    });
    act(() => {
      result.current.handlePointerUp({
        pointerId: 1,
      } as unknown as React.PointerEvent);
    });

    expect(onMove).toHaveBeenCalledTimes(1);
    const [blockId, newStart, newEnd] = onMove.mock.calls[0];
    expect(blockId).toBe(7);
    expect(newStart).toBe(540);
    expect(newEnd).toBe(600);
  });

  it("resize-top: snaps only the new start to the slot grid", () => {
    const { result, onMove, down } = setup();
    // Block at 540-570; resize top up by 15 raw minutes (one full slot).
    // startMinutes=540, rawDeltaMin=-15, snap(525)=525.
    act(() => {
      result.current.handlePointerDown(down(240), "resize-top", 7, 540, 570);
    });
    act(() => {
      result.current.handlePointerMove({
        pointerId: 1,
        clientY: 225,
      } as unknown as React.PointerEvent);
    });
    act(() => {
      result.current.handlePointerUp({
        pointerId: 1,
      } as unknown as React.PointerEvent);
    });

    expect(onMove).toHaveBeenCalledTimes(1);
    const [blockId, newStart, newEnd] = onMove.mock.calls[0];
    expect(blockId).toBe(7);
    expect(newStart).toBe(525);
    expect(newEnd).toBe(570);
  });

  it("drag below the click threshold but above a slot still fires onClickAt", () => {
    const { result, onCreate, onClickAt, onTooShort, down } = setup();
    // 2 px drag is below the 4 px click threshold, so a single press-release
    // is still treated as a click — not a drag — regardless of whether the
    // ghost block covers a full slot. onClickAt fires, neither onCreate nor
    // onTooShort do.
    act(() => {
      result.current.handlePointerDown(down(100), "create");
    });
    act(() => {
      result.current.handlePointerMove({
        pointerId: 1,
        clientY: 102,
      } as unknown as React.PointerEvent);
    });
    act(() => {
      result.current.handlePointerUp({
        pointerId: 1,
      } as unknown as React.PointerEvent);
    });

    expect(onClickAt).toHaveBeenCalledTimes(1);
    expect(onClickAt).toHaveBeenCalledWith(300, 0);
    expect(onCreate).not.toHaveBeenCalled();
    expect(onTooShort).not.toHaveBeenCalled();
  });

  it("move mode: a later pointermove does not double-count the delta", () => {
    const { result, onMove, down } = setup();

    act(() => {
      result.current.handlePointerDown(down(245), "move", 7, 540, 570);
    });
    act(() => {
      result.current.handlePointerMove({
        pointerId: 1,
        clientY: 265,
      } as unknown as React.PointerEvent);
    });
    act(() => {
      result.current.handlePointerMove({
        pointerId: 1,
        clientY: 285,
      } as unknown as React.PointerEvent);
    });
    act(() => {
      result.current.handlePointerUp({
        pointerId: 1,
      } as unknown as React.PointerEvent);
    });

    expect(onMove).toHaveBeenCalledTimes(1);
    const [, newStart, newEnd] = onMove.mock.calls[0];
    // Total travel is 40 minutes from the original 540, not 20 then another 40.
    expect(newStart).toBe(585);
    expect(newEnd).toBe(615);
  });

  it("move mode: horizontal travel changes the day index", () => {
    const { result, onMove } = setup({
      resolveDayIndex: (x: number) => (x >= 50 ? 2 : 0),
    });
    const target = { setPointerCapture: vi.fn() };

    act(() => {
      result.current.handlePointerDown(
        {
          preventDefault: vi.fn(),
          pointerId: 1,
          clientY: 245,
          clientX: 10,
          currentTarget: target,
        } as unknown as React.PointerEvent,
        "move",
        7,
        540,
        570,
        0
      );
    });
    act(() => {
      result.current.handlePointerMove({
        pointerId: 1,
        clientY: 265,
        clientX: 80,
      } as unknown as React.PointerEvent);
    });
    act(() => {
      result.current.handlePointerUp({
        pointerId: 1,
      } as unknown as React.PointerEvent);
    });

    expect(onMove).toHaveBeenCalledWith(7, 555, 585, 2);
  });

  it("touch: a hold picks the block up, and a flick cancels so the page can scroll", () => {
    vi.useFakeTimers();
    try {
      const { result, onMove, onClickAt } = setup();
      const down = {
        preventDefault: vi.fn(),
        pointerId: 1,
        pointerType: "touch",
        clientY: 245,
        clientX: 10,
        currentTarget: { setPointerCapture: vi.fn() },
      } as unknown as React.PointerEvent;

      act(() => {
        result.current.handlePointerDown(down, "move", 7, 540, 570);
      });
      expect(result.current.drag).toBeNull();

      act(() => {
        result.current.handlePointerMove({
          pointerId: 1,
          pointerType: "touch",
          clientY: 280,
          clientX: 10,
        } as unknown as React.PointerEvent);
      });
      act(() => {
        vi.advanceTimersByTime(400);
      });
      expect(result.current.drag).toBeNull();
      act(() => {
        result.current.handlePointerUp({
          pointerId: 1,
        } as unknown as React.PointerEvent);
      });
      expect(onMove).not.toHaveBeenCalled();
      expect(onClickAt).not.toHaveBeenCalled();

      act(() => {
        result.current.handlePointerDown(down, "move", 7, 540, 570);
      });
      act(() => {
        vi.advanceTimersByTime(400);
      });
      expect(result.current.drag).not.toBeNull();
      act(() => {
        result.current.handlePointerMove({
          pointerId: 1,
          clientY: 285,
          clientX: 10,
        } as unknown as React.PointerEvent);
      });
      act(() => {
        result.current.handlePointerUp({
          pointerId: 1,
        } as unknown as React.PointerEvent);
      });
      expect(onMove).toHaveBeenCalledTimes(1);
    } finally {
      vi.useRealTimers();
    }
  });

  it("measures pointer y against contentRef, ignoring a header in the scroller", () => {
    const contentRef = {
      current: {
        getBoundingClientRect: () =>
          ({
            top: 50,
            left: 0,
            right: 0,
            bottom: 0,
            width: 0,
            height: 0,
            x: 0,
            y: 50,
            toJSON: () => ({}),
          }) as DOMRect,
      } as HTMLElement,
    };
    const { result, onClickAt } = setup({ contentRef });
    act(() => {
      result.current.handlePointerDown(
        {
          preventDefault: vi.fn(),
          pointerId: 1,
          clientY: 50,
          currentTarget: { setPointerCapture: vi.fn() },
        } as unknown as React.PointerEvent,
        "create"
      );
    });
    act(() => {
      result.current.handlePointerUp({
        pointerId: 1,
      } as unknown as React.PointerEvent);
    });
    // content top is 50, so localY is 0 → 300. The scroll container stub sits at 100.
    expect(onClickAt).toHaveBeenCalledWith(300, 0);
  });

  it("pointercancel drops a drag without saving it", () => {
    const { result, onMove, down } = setup();
    act(() => {
      result.current.handlePointerDown(down(245), "move", 7, 540, 570);
    });
    act(() => {
      result.current.handlePointerMove({
        pointerId: 1,
        clientY: 285,
      } as unknown as React.PointerEvent);
    });
    act(() => {
      result.current.handlePointerCancel({
        pointerId: 1,
      } as unknown as React.PointerEvent);
    });
    expect(onMove).not.toHaveBeenCalled();
    expect(result.current.drag).toBeNull();
  });

  it("touch: a tap on empty space still creates via onClickAt", () => {
    const { result, onClickAt, onCreate } = setup();
    act(() => {
      result.current.handlePointerDown(
        {
          preventDefault: vi.fn(),
          pointerId: 1,
          pointerType: "touch",
          clientY: 100,
          clientX: 0,
          currentTarget: { setPointerCapture: vi.fn() },
        } as unknown as React.PointerEvent,
        "create"
      );
    });
    act(() => {
      result.current.handlePointerUp({
        pointerId: 1,
      } as unknown as React.PointerEvent);
    });
    expect(onClickAt).toHaveBeenCalledWith(300, 0);
    expect(onCreate).not.toHaveBeenCalled();
    expect(result.current.drag).toBeNull();
  });
});
