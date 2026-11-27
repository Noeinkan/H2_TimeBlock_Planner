import { describe, expect, it } from "vitest";
import {
  snapMinutes,
  snapDelta,
  minutesToY,
  yToMinutes,
  pxPerMinute,
  dayIndexFromClientX,
  clampMove,
  clampResize,
} from "../src/components/ScheduleGrid/snap";

describe("snap", () => {
  it("snaps to 15 min", () => {
    expect(snapMinutes(47)).toBe(45);
    expect(snapMinutes(53)).toBe(60);
    expect(snapMinutes(8)).toBe(15);
  });

  it("snaps delta", () => {
    expect(snapDelta(22)).toBe(15);
    expect(snapDelta(38)).toBe(45);
  });

  it("converts y to minutes", () => {
    const px = pxPerMinute(72 * 16, 5, 23);
    expect(yToMinutes(0, 5, px)).toBe(300);
  });

  it("converts minutes to y", () => {
    const px = pxPerMinute(72 * 16, 5, 23);
    expect(minutesToY(360, 5, px)).toBe(60 * px);
  });

  it("maps a pointer x onto a day column", () => {
    expect(dayIndexFromClientX(0, 0, 300, 3, 1)).toBe(0);
    expect(dayIndexFromClientX(150, 0, 300, 3, 1)).toBe(1);
    expect(dayIndexFromClientX(250, 0, 300, 3, 1)).toBe(2);
    expect(dayIndexFromClientX(999, 0, 300, 3, 1)).toBe(2);
    expect(dayIndexFromClientX(Number.NaN, 0, 0, 3, 1)).toBe(1);
  });

  it("keeps a moved block inside the visible hours without shrinking it", () => {
    expect(clampMove(200, 260, 300, 1380)).toEqual([300, 360]);
    expect(clampMove(1360, 1420, 300, 1380)).toEqual([1320, 1380]);
  });

  it("keeps a resized edge on the grid and at least one slot long", () => {
    expect(clampResize(540, 540, 300, 1380)).toEqual([540, 555]);
    expect(clampResize(200, 400, 300, 1380)).toEqual([300, 400]);
  });
});
