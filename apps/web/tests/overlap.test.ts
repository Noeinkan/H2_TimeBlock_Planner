import { describe, expect, it } from "vitest";
import { blocksOverlap } from "../src/components/ScheduleGrid/overlap";
import type { Block } from "../src/types";

const block = (id: number, start: string, end: string): Block => ({
  id,
  day_id: 1,
  start_utc: start,
  end_utc: end,
  title: `B${id}`,
  category: "deep",
  notes: "",
  status: "planned",
});

describe("overlap", () => {
  it("detects overlap", () => {
    const blocks = [block(1, "2026-07-01T09:00:00Z", "2026-07-01T10:00:00Z")];
    const conflict = blocksOverlap(blocks, 9 * 60 + 30, 10 * 60 + 30);
    expect(conflict?.id).toBe(1);
  });

  it("excludes self", () => {
    const blocks = [block(1, "2026-07-01T09:00:00Z", "2026-07-01T10:00:00Z")];
    expect(blocksOverlap(blocks, 9 * 60, 10 * 60, 1)).toBeNull();
  });
});
