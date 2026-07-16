import { describe, expect, it } from "vitest";
import { render, screen } from "@testing-library/react";
import { MetricsBar } from "../src/components/MetricsBar";

describe("MetricsBar", () => {
  it("shows deep hours and streak", () => {
    render(
      <MetricsBar
        date="2026-07-01"
        stats={{
          range: "7d",
          deep_hours_planned: 4,
          deep_hours_done: 2,
          shutdown_days: 3,
          streak: 5,
          by_day: [{ date: "2026-07-01", planned: 4, done: 2, shutdown: true }],
        }}
      />
    );
    expect(screen.getByText(/2\.0/)).toBeInTheDocument();
    expect(screen.getByText(/5/)).toBeInTheDocument();
  });
});
