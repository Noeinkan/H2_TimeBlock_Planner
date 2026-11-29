import { describe, expect, it } from "vitest";
import { offHoursBands } from "../src/components/ScheduleGrid/workHours";

describe("offHoursBands", () => {
  it("marks before 09:00 and from 18:00 inside the visible range", () => {
    expect(offHoursBands(5 * 60, 23 * 60)).toEqual([
      { start: 300, end: 540 },
      { start: 1080, end: 1380 },
    ]);
  });

  it("returns nothing when the grid shows working hours only", () => {
    expect(offHoursBands(9 * 60, 18 * 60)).toEqual([]);
    expect(offHoursBands(10 * 60, 17 * 60)).toEqual([]);
  });

  it("clips to a range that starts or ends out of hours", () => {
    expect(offHoursBands(7 * 60, 12 * 60)).toEqual([{ start: 420, end: 540 }]);
    expect(offHoursBands(19 * 60, 23 * 60)).toEqual([{ start: 1140, end: 1380 }]);
  });
});
