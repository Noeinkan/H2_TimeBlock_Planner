import { describe, expect, it } from "vitest";
import { slotFromClientPoint } from "../src/components/ScheduleGrid/linearDrop";

const base = {
  left: 0,
  top: 100,
  width: 300,
  height: 600,
  dates: ["2026-07-01", "2026-07-02", "2026-07-03"],
  startHour: 5,
  endHour: 23,
  pxPerMin: 1,
};

describe("slotFromClientPoint", () => {
  it("returns null outside the columns", () => {
    expect(slotFromClientPoint({ ...base, clientX: -1, clientY: 120 })).toBeNull();
    expect(slotFromClientPoint({ ...base, clientX: 10, clientY: 90 })).toBeNull();
  });

  it("snaps a point to a day column and a 15-minute start", () => {
    const slot = slotFromClientPoint({ ...base, clientX: 250, clientY: 147 });
    expect(slot).toEqual({ date: "2026-07-03", startMin: 5 * 60 + 45 });
  });

  it("keeps a one-hour block inside the visible day", () => {
    const slot = slotFromClientPoint({
      ...base,
      height: 1300,
      clientX: 10,
      clientY: 100 + 1100,
    });
    expect(slot?.date).toBe("2026-07-01");
    expect(slot && slot.startMin + 60).toBeLessThanOrEqual(23 * 60);
  });
});