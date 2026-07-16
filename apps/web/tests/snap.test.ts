import { describe, expect, it } from "vitest";
import { snapMinutes, snapDelta, minutesToY, yToMinutes, pxPerMinute } from "../src/components/ScheduleGrid/snap";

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
});
