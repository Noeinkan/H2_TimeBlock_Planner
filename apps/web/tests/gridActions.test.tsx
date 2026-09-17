import { beforeEach, describe, expect, it, vi } from "vitest";
import { createRef } from "react";
import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { api } from "../src/api/client";
import { ScheduleGrid, type ScheduleGridHandle } from "../src/components/ScheduleGrid/ScheduleGrid";
import { ToastContext, type ToastApi, type ToastOptions } from "../src/components/toast/toastContext";
import { TopPriorities } from "../src/components/SidePanel/TopPriorities";
import { londonDateStr } from "../src/lib/tz";
import type { Block } from "../src/types";

vi.mock("../src/api/client", () => ({
  api: {
    createBlock: vi.fn(),
    updateBlock: vi.fn(),
    deleteBlock: vi.fn().mockResolvedValue(undefined),
    promoteInbox: vi.fn(),
    redraw: vi.fn(),
    updatePriority: vi.fn(),
    deletePriority: vi.fn().mockResolvedValue(undefined),
    createPriority: vi.fn(),
  },
  ApiError: class extends Error {},
  errorMessage: (_e: unknown, fallback: string) => fallback,
}));

const mocked = api as unknown as Record<string, ReturnType<typeof vi.fn>>;

const doneBlock: Block = {
  id: 42,
  day_id: 1,
  start_utc: "2026-01-15T09:00:00Z",
  end_utc: "2026-01-15T10:00:00Z",
  title: "Write report",
  category: "deep",
  notes: "draft 2",
  status: "done",
};

function recordingToasts() {
  const calls: { message: string; options?: ToastOptions }[] = [];
  const value: ToastApi = {
    show: (message, options) => {
      calls.push({ message, options });
      return calls.length;
    },
    dismiss: () => {},
  };
  return { calls, value };
}

describe("ScheduleGrid actions", () => {
  beforeEach(() => Object.values(mocked).forEach((fn) => fn.mockClear?.()));

  it("offers Undo after deleting and restores the block with its status", async () => {
    mocked.createBlock.mockResolvedValueOnce({ ...doneBlock, id: 43, status: "planned" });
    mocked.updateBlock.mockResolvedValueOnce({ ...doneBlock, id: 43 });
    const toasts = recordingToasts();
    const onBlocksChange = vi.fn();
    render(
      <ToastContext.Provider value={toasts.value}>
        <ScheduleGrid date="2026-01-15" blocks={[doneBlock]} onBlocksChange={onBlocksChange} />
      </ToastContext.Provider>
    );

    fireEvent.click(screen.getByRole("button", { name: "Delete block" }));
    await waitFor(() => expect(onBlocksChange).toHaveBeenCalledWith([]));
    const undo = toasts.calls.find((c) => c.options?.action)?.options?.action;
    expect(undo?.label).toBe("Undo");

    await act(async () => undo?.onClick());
    await waitFor(() => expect(mocked.updateBlock).toHaveBeenCalledWith(43, { status: "done" }));
    expect(mocked.createBlock).toHaveBeenCalledWith(
      expect.objectContaining({
        date: "2026-01-15",
        start_utc: doneBlock.start_utc,
        title: "Write report",
        category: "deep",
        notes: "draft 2",
      })
    );
  });

  it("adds a block in the next free slot through the handle and opens the editor", async () => {
    mocked.createBlock.mockImplementation((body: Record<string, unknown>) =>
      Promise.resolve({ ...doneBlock, id: 50, status: "planned", ...body })
    );
    const ref = createRef<ScheduleGridHandle>();
    render(<ScheduleGrid ref={ref} date="2026-01-15" blocks={[doneBlock]} onBlocksChange={vi.fn()} />);
    await act(async () => ref.current?.addBlock());
    // Not today, so the search starts at 09:00; 09:00–10:00 is taken.
    expect(mocked.createBlock).toHaveBeenCalledWith(
      expect.objectContaining({ start_utc: "2026-01-15T10:00:00.000Z", end_utc: "2026-01-15T11:00:00.000Z" })
    );
    expect(await screen.findByTestId("edit-modal")).toBeInTheDocument();
  });

  it("shows the now line only on today", () => {
    const { rerender } = render(<ScheduleGrid date="2026-01-15" blocks={[]} onBlocksChange={vi.fn()} />);
    expect(screen.queryByTestId("now-line")).toBeNull();
    rerender(<ScheduleGrid date={londonDateStr()} blocks={[]} onBlocksChange={vi.fn()} />);
    expect(screen.getByTestId("now-line")).toBeInTheDocument();
  });
});

describe("TopPriorities", () => {
  const items = [
    { id: 1, position: 1, text: "Ship it", done: false, completed_at: null },
    { id: 2, position: 2, text: "Tidy up", done: false, completed_at: null },
  ];

  it("renames a priority inline", async () => {
    mocked.updatePriority.mockResolvedValueOnce({ ...items[0], text: "Ship it today" });
    const onChange = vi.fn();
    render(<TopPriorities date="2026-01-15" items={items} onChange={onChange} />);
    fireEvent.click(screen.getByRole("button", { name: "Ship it" }));
    const field = screen.getByLabelText("Priority text");
    fireEvent.change(field, { target: { value: "Ship it today" } });
    fireEvent.keyDown(field, { key: "Enter" });
    await waitFor(() => expect(mocked.updatePriority).toHaveBeenCalledWith("2026-01-15", 1, { text: "Ship it today" }));
    expect(onChange).toHaveBeenCalledWith([expect.objectContaining({ text: "Ship it today" }), items[1]]);
  });

  it("removes a priority", async () => {
    const onChange = vi.fn();
    render(<TopPriorities date="2026-01-15" items={items} onChange={onChange} />);
    fireEvent.click(screen.getByRole("button", { name: 'Remove "Tidy up"' }));
    await waitFor(() => expect(onChange).toHaveBeenCalledWith([items[0]]));
    expect(mocked.deletePriority).toHaveBeenCalledWith("2026-01-15", 2);
  });
});
