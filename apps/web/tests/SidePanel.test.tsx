import { describe, expect, it, vi } from "vitest";
import { act, fireEvent, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { SidePanel } from "../src/components/SidePanel/SidePanel";
import { NotesField } from "../src/components/SidePanel/Notes";
import type { DayBundle } from "../src/types";

vi.mock("../src/api/client", () => ({
  api: {
    createPriority: vi.fn().mockResolvedValue({ id: 1, position: 1, text: "MIT", done: false, completed_at: null }),
    updatePriority: vi.fn(),
    createInbox: vi.fn().mockResolvedValue({
      id: 1,
      text: "task",
      created_at: new Date().toISOString(),
      triaged_at: null,
      promoted_block_id: null,
    }),
    triageInbox: vi.fn(),
    updateDay: vi.fn().mockResolvedValue({}),
    shutdown: vi.fn(),
    linearIssues: vi.fn().mockResolvedValue({ configured: false, issues: [], detail: "LINEAR_API_KEY is not set" }),
    linearCreateSubissue: vi.fn(),
    linearMoveParent: vi.fn(),
    linearClose: vi.fn(),
  },
  errorMessage: (_e: unknown, fallback: string) => fallback,
}));

const bundle: DayBundle = {
  date: "2026-07-01",
  blocks: [],
  top_priorities: [],
  inbox: [],
  notes: "",
  grateful: "",
  shutdown: { done: false, at: null },
};

describe("SidePanel", () => {
  it("renders sections", () => {
    render(<SidePanel date="2026-07-01" bundle={bundle} onBundlePatch={vi.fn()} onShutdownComplete={vi.fn()} />);
    expect(screen.getByText("Top Priorities")).toBeInTheDocument();
    expect(screen.getByText("Capture Inbox")).toBeInTheDocument();
  });

  it("adds inbox item on Enter", async () => {
    const user = userEvent.setup();
    const onPatch = vi.fn();
    render(<SidePanel date="2026-07-01" bundle={bundle} onBundlePatch={onPatch} onShutdownComplete={vi.fn()} />);
    const input = screen.getByPlaceholderText("Quick capture, press Enter");
    await user.type(input, "new task{Enter}");
    const { api } = await import("../src/api/client");
    expect(api.createInbox).toHaveBeenCalledWith("2026-07-01", "new task");
    expect(onPatch).toHaveBeenCalledWith({ inbox: [expect.objectContaining({ text: "task" })] });
  });
});

describe("NotesField", () => {
  it("autosaves after typing stops and saves pending text when the date changes", async () => {
    vi.useFakeTimers();
    try {
      const { api } = await import("../src/api/client");
      const updateDay = api.updateDay as unknown as ReturnType<typeof vi.fn>;
      updateDay.mockClear();

      const { rerender } = render(
        <NotesField date="2026-07-01" field="grateful" label="Grateful for" value="" onChange={vi.fn()} />
      );
      fireEvent.change(screen.getByLabelText("Grateful for"), { target: { value: "sun" } });
      expect(updateDay).not.toHaveBeenCalled();
      await act(async () => {
        vi.advanceTimersByTime(900);
      });
      expect(updateDay).toHaveBeenCalledWith("2026-07-01", { grateful: "sun" }, { keepalive: false });

      fireEvent.change(screen.getByLabelText("Grateful for"), { target: { value: "sun and tea" } });
      rerender(<NotesField date="2026-07-02" field="grateful" label="Grateful for" value="" onChange={vi.fn()} />);
      await act(async () => {});
      expect(updateDay).toHaveBeenLastCalledWith("2026-07-01", { grateful: "sun and tea" }, { keepalive: false });
    } finally {
      vi.useRealTimers();
    }
  });
});
