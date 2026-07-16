import { describe, expect, it, vi } from "vitest";
import { render, screen, fireEvent } from "@testing-library/react";
import { DateHeader } from "../src/components/DateHeader";

describe("DateHeader", () => {
  it("toggles today and tomorrow", () => {
    const onChange = vi.fn();
    render(<DateHeader date="2026-07-01" onDateChange={onChange} />);
    fireEvent.click(screen.getByText("Tomorrow"));
    expect(onChange).toHaveBeenCalled();
  });
});
