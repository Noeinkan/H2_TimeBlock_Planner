import { describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import type { Block } from "../src/types";
import { findFreeSlot } from "../src/components/ScheduleGrid/freeSlot";
import { fitHours } from "../src/components/ScheduleGrid/useHourRange";
import { useKeyboardShortcuts } from "../src/hooks/useKeyboardShortcuts";
import { Menu } from "../src/components/ui/Menu";

const block = (id: number, start: string, end: string, overrides: Partial<Block> = {}): Block => ({
  id,
  day_id: 1,
  start_utc: start,
  end_utc: end,
  title: `Block ${id}`,
  category: "shallow",
  notes: "",
  status: "planned",
  ...overrides,
});

// 2026-01-15 is winter: London time == UTC, which keeps the arithmetic readable.
const nineToTen = block(1, "2026-01-15T09:00:00Z", "2026-01-15T10:00:00Z");
const tenToEleven = block(2, "2026-01-15T10:00:00Z", "2026-01-15T11:00:00Z");

describe("findFreeSlot", () => {
  it("returns the first free hour at or after the start, on the 15-minute grid", () => {
    expect(findFreeSlot([nineToTen, tenToEleven], 9 * 60 + 5)).toEqual({ start: 11 * 60, end: 12 * 60 });
    expect(findFreeSlot([], 8 * 60 + 1)).toEqual({ start: 8 * 60 + 15, end: 9 * 60 + 15 });
  });

  it("falls back to a shorter slot and gives up when the day is full", () => {
    const lateBlock = block(3, "2026-01-15T23:30:00Z", "2026-01-16T00:00:00Z");
    expect(findFreeSlot([lateBlock], 23 * 60)).toEqual({ start: 23 * 60, end: 23 * 60 + 30 });
    const allDay = block(4, "2026-01-15T00:00:00Z", "2026-01-16T00:00:00Z");
    expect(findFreeSlot([allDay], 0)).toBeNull();
  });
});

describe("fitHours", () => {
  it("covers a normal working day when nothing is planned", () => {
    expect(fitHours([], null)).toEqual({ start: 7, end: 19 });
  });

  it("widens to the blocks and to the current time", () => {
    const early = block(5, "2026-01-15T05:30:00Z", "2026-01-15T06:00:00Z");
    const late = block(6, "2026-01-15T20:00:00Z", "2026-01-15T21:15:00Z");
    expect(fitHours([early, late], null)).toEqual({ start: 5, end: 22 });
    expect(fitHours([], 22 * 60 + 10)).toEqual({ start: 7, end: 24 });
    expect(fitHours([], 12 * 60)).toEqual({ start: 7, end: 19 });
  });
});

function ShortcutProbe({ onT }: { onT: () => void }) {
  useKeyboardShortcuts({ t: onT });
  return <input aria-label="field" />;
}

describe("useKeyboardShortcuts", () => {
  it("fires on the key but not while typing, with modifiers, or with a dialog open", () => {
    const onT = vi.fn();
    render(<ShortcutProbe onT={onT} />);
    fireEvent.keyDown(window, { key: "t" });
    expect(onT).toHaveBeenCalledTimes(1);

    fireEvent.keyDown(screen.getByLabelText("field"), { key: "t" });
    fireEvent.keyDown(window, { key: "t", ctrlKey: true });
    expect(onT).toHaveBeenCalledTimes(1);

    const modal = document.createElement("div");
    modal.setAttribute("aria-modal", "true");
    document.body.appendChild(modal);
    fireEvent.keyDown(window, { key: "t" });
    modal.remove();
    expect(onT).toHaveBeenCalledTimes(1);
  });
});

describe("Menu", () => {
  it("opens, moves with arrow keys, runs the item and closes", async () => {
    const onA = vi.fn();
    const onB = vi.fn();
    render(
      <Menu
        label="More actions"
        trigger="…"
        items={[{ label: "Alpha", onSelect: onA }, null, { label: "Beta", onSelect: onB }]}
      />
    );
    const trigger = screen.getByRole("button", { name: "More actions" });
    fireEvent.click(trigger);
    expect(trigger).toHaveAttribute("aria-expanded", "true");
    await waitFor(() => expect(document.activeElement).toHaveTextContent("Alpha"));
    fireEvent.keyDown(document, { key: "ArrowDown" });
    expect(document.activeElement).toHaveTextContent("Beta");
    fireEvent.click(screen.getByRole("menuitem", { name: "Beta" }));
    expect(onB).toHaveBeenCalled();
    expect(onA).not.toHaveBeenCalled();
    expect(screen.queryByRole("menu")).toBeNull();
  });

  it("closes on Escape", () => {
    render(<Menu label="More actions" trigger="…" items={[{ label: "Alpha", onSelect: vi.fn() }]} />);
    fireEvent.click(screen.getByRole("button", { name: "More actions" }));
    fireEvent.keyDown(document, { key: "Escape" });
    expect(screen.queryByRole("menu")).toBeNull();
  });
});
