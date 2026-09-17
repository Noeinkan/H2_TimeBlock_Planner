import { describe, expect, it } from "vitest";
import { render, screen } from "@testing-library/react";
import { MetricsBar } from "../src/components/MetricsBar";
import type { Block } from "../src/types";

const block = (overrides: Partial<Block>): Block => ({
  id: 1,
  day_id: 1,
  start_utc: "2026-07-01T08:00:00.000Z",
  end_utc: "2026-07-01T10:00:00.000Z",
  title: "",
  category: "deep",
  notes: "",
  status: "planned",
  ...overrides,
});

describe("MetricsBar", () => {
  it("sums deep hours from the blocks on screen and shows the streak", () => {
    render(
      <MetricsBar
        streak={5}
        blocks={[
          block({ id: 1, status: "done" }),
          block({ id: 2, start_utc: "2026-07-01T11:00:00.000Z", end_utc: "2026-07-01T14:00:00.000Z" }),
          block({ id: 3, category: "meeting", status: "done" }),
        ]}
      />
    );
    const bar = screen.getByTestId("metrics-bar");
    expect(bar).toHaveTextContent("2.0");
    expect(bar).toHaveTextContent("5.0");
    expect(bar).toHaveTextContent("5");
  });
});
