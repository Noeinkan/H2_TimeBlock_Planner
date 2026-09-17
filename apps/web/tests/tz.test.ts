import { describe, expect, it } from "vitest";
import {
  addDays,
  londonDateOf,
  londonDateStr,
  minutesFromMidnightLondon,
  parseUtc,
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
  });

  it("reads a timestamp without an offset as UTC, not browser-local time", () => {
    // 06:00 UTC in August is 07:00 in London (BST).
    expect(parseUtc("2026-08-22T06:00:00").toISOString()).toBe("2026-08-22T06:00:00.000Z");
    expect(minutesFromMidnightLondon("2026-08-22T06:00:00")).toBe(7 * 60);
    expect(minutesFromMidnightLondon("2026-08-22T06:00:00Z")).toBe(7 * 60);
    expect(minutesFromMidnightLondon("2026-08-22T06:00:00+00:00")).toBe(7 * 60);
    expect(londonDateOf("2026-08-22T23:30:00")).toBe("2026-08-23");
  });

  it("converts 24:00 to midnight at the start of the next London day", () => {
    expect(utcFromLondonMinutes("2026-07-01", 24 * 60)).toBe("2026-07-01T23:00:00.000Z");
    expect(utcFromLondonMinutes("2026-01-15", 24 * 60)).toBe("2026-01-16T00:00:00.000Z");
  });

  it("handles both sides of a DST change", () => {
    expect(utcFromLondonMinutes("2026-03-28", 9 * 60)).toBe("2026-03-28T09:00:00.000Z");
    expect(utcFromLondonMinutes("2026-03-30", 9 * 60)).toBe("2026-03-30T08:00:00.000Z");
  });
});
