import { describe, expect, it, vi } from "vitest";
import { render, screen, fireEvent } from "@testing-library/react";
import { DateHeader } from "../src/components/DateHeader";
import { londonDateStr } from "../src/lib/tz";

describe("DateHeader", () => {
  it("steps to the previous and next day and back to today", () => {
    const onChange = vi.fn();
    render(<DateHeader date="2026-07-01" onDateChange={onChange} />);
    fireEvent.click(screen.getByRole("button", { name: "Next day" }));
    expect(onChange).toHaveBeenLastCalledWith("2026-07-02");
    fireEvent.click(screen.getByRole("button", { name: "Previous day" }));
    expect(onChange).toHaveBeenLastCalledWith("2026-06-30");
    fireEvent.click(screen.getByRole("button", { name: "Today" }));
    expect(onChange).toHaveBeenLastCalledWith(londonDateStr());
  });

  it("steps a week at a time in week view", () => {
    const onChange = vi.fn();
    render(<DateHeader date="2026-07-01" onDateChange={onChange} step={7} title="29 Jun – 5 Jul" />);
    fireEvent.click(screen.getByRole("button", { name: "Next week" }));
    expect(onChange).toHaveBeenLastCalledWith("2026-07-08");
    expect(screen.getByText("29 Jun – 5 Jul")).toBeInTheDocument();
  });

  it("shows the long date", () => {
    render(<DateHeader date="2026-07-01" onDateChange={vi.fn()} />);
    expect(screen.getByText(/Wednesday 1 July/)).toBeInTheDocument();
  });
});
