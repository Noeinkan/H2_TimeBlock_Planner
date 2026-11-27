import { describe, expect, it } from "vitest";
import {
  londonDateStr,
  addDays,
  minutesFromMidnightLondon,
  minutesOnDay,
  utcFromLondonMinutes,
  startOfIsoWeek,
  visibleDates,
} from "../src/lib/tz";

describe("tz", () => {
  it("formats london date", () => {
    const d = new Date("2026-07-01T12:00:00Z");
    expect(londonDateStr(d)).toMatch(/^\d{4}-\d{2}-\d{2}$/);
  });

  it("adds days", () => {
    expect(addDays("2026-07-01", 1)).toBe("2026-07-02");
  });

  it("round-trips london minutes", () => {
    const iso = utcFromLondonMinutes("2026-07-01", 9 * 60 + 30);
    expect(minutesFromMidnightLondon(iso)).toBe(9 * 60 + 30);
    expect(londonDateStr(new Date(iso))).toBe("2026-07-01");
  });

  it("maps end-of-day to the next London midnight", () => {
    const iso = utcFromLondonMinutes("2026-07-01", 24 * 60);
    expect(londonDateStr(new Date(iso))).toBe("2026-07-02");
    expect(minutesFromMidnightLondon(iso)).toBe(0);
    expect(minutesOnDay(iso, "2026-07-01")).toBe(24 * 60);
  });

  it("round-trips a winter time", () => {
    const iso = utcFromLondonMinutes("2026-01-15", 9 * 60);
    expect(minutesFromMidnightLondon(iso)).toBe(9 * 60);
    expect(londonDateStr(new Date(iso))).toBe("2026-01-15");
  });

  it("starts the week on Monday and builds day, 3-day, and week spans", () => {
    // 2026-07-01 is a Wednesday.
    expect(startOfIsoWeek("2026-07-01")).toBe("2026-06-29");
    expect(visibleDates("2026-07-01", 1)).toEqual(["2026-07-01"]);
    expect(visibleDates("2026-07-01", 3)).toEqual(["2026-06-30", "2026-07-01", "2026-07-02"]);
    expect(visibleDates("2026-07-01", 7)).toEqual([
      "2026-06-29",
      "2026-06-30",
      "2026-07-01",
      "2026-07-02",
      "2026-07-03",
      "2026-07-04",
      "2026-07-05",
    ]);
  });
});
