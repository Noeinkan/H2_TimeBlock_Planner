import { describe, expect, it } from "vitest";
import {
  londonDateStr,
  addDays,
  minutesFromMidnightLondon,
  minutesOnDay,
  utcFromLondonMinutes,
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
});
