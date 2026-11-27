import { describe, expect, it, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { SidePanel } from "../src/components/SidePanel/SidePanel";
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
    updateDay: vi.fn(),
    shutdown: vi.fn(),
    linearIssues: vi.fn().mockResolvedValue({ configured: false, issues: [], detail: "LINEAR_API_KEY is not set" }),
    linearCreateSubissue: vi.fn(),
    linearMoveParent: vi.fn(),
    linearClose: vi.fn(),
  },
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
    render(
      <SidePanel
        date="2026-07-01"
        bundle={bundle}
        onBundleChange={vi.fn()}
        onInboxDragStart={vi.fn()}
        onShutdownComplete={vi.fn()}
      />
    );
    expect(screen.getByText("Top Priorities")).toBeInTheDocument();
    expect(screen.getByText("Capture Inbox")).toBeInTheDocument();
  });

  it("adds inbox item on Enter", async () => {
    const user = userEvent.setup();
    const onChange = vi.fn();
    render(
      <SidePanel
        date="2026-07-01"
        bundle={bundle}
        onBundleChange={onChange}
        onInboxDragStart={vi.fn()}
        onShutdownComplete={vi.fn()}
      />
    );
    const input = screen.getByPlaceholderText("Quick capture, press Enter");
    await user.type(input, "new task{Enter}");
    const { api } = await import("../src/api/client");
    expect(api.createInbox).toHaveBeenCalled();
  });
});
