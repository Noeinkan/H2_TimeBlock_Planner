import { describe, expect, it, vi, beforeEach } from "vitest";
import { render, screen, fireEvent, waitFor, act, createEvent, within } from "@testing-library/react";
import { ScheduleGrid } from "../src/components/ScheduleGrid/ScheduleGrid";
import { LinearIssues } from "../src/components/SidePanel/LinearIssues";
import { createRef } from "react";
import type { ScheduleGridHandle } from "../src/components/ScheduleGrid/ScheduleGrid";
import type { Block } from "../src/types";

const createdBlock = (overrides: Partial<Block> = {}): Block => ({
  id: 1,
  day_id: 1,
  start_utc: "2026-07-01T08:00:00.000Z",
  end_utc: "2026-07-01T09:30:00.000Z",
  title: "New block",
  category: "shallow",
  notes: "",
  status: "planned",
  ...overrides,
});

vi.mock("../src/api/client", () => ({
  api: {
    linearIssues: vi.fn(),
    createBlock: vi.fn().mockImplementation((body: Record<string, unknown>) =>
      Promise.resolve({
        id: 1,
        day_id: 1,
        start_utc: body.start_utc,
        end_utc: body.end_utc,
        title: body.title ?? "New block",
        category: body.category ?? "shallow",
        notes: (body.notes as string) ?? "",
        status: "planned",
        linear_issue_id: body.linear_issue_id,
        linear_identifier: body.linear_identifier,
      })
    ),
    updateBlock: vi.fn().mockImplementation((_id: number, body: Record<string, unknown>) =>
      Promise.resolve({
        id: 1,
        day_id: 1,
        start_utc: body.start_utc ?? "2026-07-01T08:00:00.000Z",
        end_utc: body.end_utc ?? "2026-07-01T09:30:00.000Z",
        title: body.title ?? "New block",
        category: body.category ?? "shallow",
        notes: (body.notes as string) ?? "",
        status: body.status ?? "planned",
      })
    ),
    deleteBlock: vi.fn().mockResolvedValue(undefined),
    redraw: vi.fn(),
    promoteInbox: vi.fn().mockImplementation((id: number, body: Record<string, unknown>) =>
      Promise.resolve({
        id: 100 + id,
        day_id: 1,
        start_utc: body.start_utc,
        end_utc: body.end_utc,
        title: body.title,
        category: "shallow",
        notes: "",
        status: "planned",
      })
    ),
  },
  ApiError: class extends Error {
    status = 409;
  },
  errorMessage: (e: unknown, fallback: string) => (e instanceof Error && e.message) || fallback,
}));

const existingBlocks: Block[] = [];

/**
 * jsdom 26 + React 19 + fireEvent.pointerDown does not propagate clientY
 * into the synthetic event, so we synthesize a pointer event with
 * `clientY` and `pointerId` manually and dispatch it on the element.
 * Cancelled in a `fireEvent`-style signature for clarity.
 */
function firePointer(
  el: Element,
  type: "pointerdown" | "pointerup" | "pointermove",
  opts: { clientY: number; pointerId: number; pointerType?: string }
) {
  const ev = new Event(type, { bubbles: true, cancelable: true }) as unknown as {
    clientY: number;
    pointerId: number;
    pointerType: string;
  };
  Object.defineProperty(ev, "clientY", { value: opts.clientY, configurable: true });
  Object.defineProperty(ev, "pointerId", { value: opts.pointerId, configurable: true });
  Object.defineProperty(ev, "pointerType", {
    value: opts.pointerType ?? "mouse",
    configurable: true,
  });
  el.dispatchEvent(ev as unknown as Event);
}

describe("ScheduleGrid", () => {
  beforeEach(async () => {
    existingBlocks.length = 0;
    localStorage.clear();
    // The api client is mocked at the module level; reset call history so
    // assertions like "not.toHaveBeenCalled()" aren't contaminated by
    // earlier tests in this file.
    const { api } = await import("../src/api/client");
    Object.values(api).forEach((fn) => {
      if (typeof (fn as { mockClear?: unknown }).mockClear === "function") {
        (fn as unknown as { mockClear: () => void }).mockClear();
      }
    });
  });

  it("schedules a Linear issue on the active day with its link intact", async () => {
    const { api } = await import("../src/api/client");
    render(<ScheduleGrid date="2026-07-01" blocks={[]} onBlocksChange={vi.fn()} />);
    const content = screen.getByTestId("schedule-grid").firstElementChild as HTMLElement;
    vi.spyOn(content, "getBoundingClientRect").mockReturnValue(
      DOMRect.fromRect({ x: 20, y: 120, width: 400, height: 600 })
    );

    fireEvent(window, new CustomEvent("tb-linear-drop", {
      detail: {
        issue: { id: "issue-1", identifier: "ENG-2", title: "Plan the release" },
        clientX: 100,
        clientY: 200,
      },
    }));

    await waitFor(() =>
      expect(api.createBlock).toHaveBeenCalledWith(expect.objectContaining({
        date: "2026-07-01",
        title: "Plan the release",
        category: "deep",
        linear_issue_id: "issue-1",
        linear_identifier: "ENG-2",
      }))
    );
  });

  it("schedules from the issue list in the next open slot and opens the editor", async () => {
    const { api } = await import("../src/api/client");
    vi.mocked(api.linearIssues).mockResolvedValue({
      configured: true,
      issues: [{
        id: "issue-1",
        identifier: "ENG-2",
        title: "Plan the release",
        url: "https://linear.app/issue/ENG-2",
        state: { id: "todo", name: "Todo", type: "unstarted" },
        team_id: "team-1",
        children: [],
      }],
      detail: null,
    });
    const grid = createRef<ScheduleGridHandle>();
    render(<>
      <LinearIssues onSchedule={async (issue) => { await grid.current?.scheduleLinearIssue(issue); }} />
      <ScheduleGrid ref={grid} date="2026-07-01" blocks={[createdBlock({ id: 41 })]} onBlocksChange={vi.fn()} />
    </>);

    fireEvent.click(await screen.findByRole("button", { name: "Schedule ENG-2" }));

    const dialog = await screen.findByRole("dialog", { name: "Edit block" });
    expect(within(dialog).getByRole("link", { name: "Open ENG-2 in Linear" })).toHaveAttribute(
      "href", "/api/linear/issues/issue-1/open"
    );
    expect(api.createBlock).toHaveBeenCalledTimes(1);
    expect(api.createBlock).toHaveBeenCalledWith(expect.objectContaining({
      date: "2026-07-01",
      start_utc: "2026-07-01T09:30:00.000Z",
      end_utc: "2026-07-01T10:30:00.000Z",
      title: "Plan the release",
      category: "deep",
      linear_issue_id: "issue-1",
      linear_identifier: "ENG-2",
    }));
  });

  it("renders grid", () => {
    render(
      <ScheduleGrid
        date="2026-07-01"
        blocks={existingBlocks}
        onBlocksChange={vi.fn()}
      />
    );
    expect(screen.getByTestId("schedule-grid")).toBeInTheDocument();
  });

  it("places a partially overlapping event in a separate lane", () => {
    const first = createdBlock({ id: 41 });
    const second = createdBlock({
      id: 42,
      start_utc: "2026-07-01T09:00:00Z",
      end_utc: "2026-07-01T10:00:00Z",
    });
    const adjacent = createdBlock({
      id: 43,
      start_utc: "2026-07-01T10:00:00Z",
      end_utc: "2026-07-01T11:00:00Z",
    });
    render(
      <ScheduleGrid date="2026-07-01" blocks={[first, second, adjacent]} onBlocksChange={vi.fn()} />
    );
    const firstCard = screen.getByTestId("block-41");
    const secondCard = screen.getByTestId("block-42");
    expect(firstCard).toHaveAccessibleName(/schedule conflict/);
    expect(secondCard).toHaveAccessibleName(/schedule conflict/);
    expect(firstCard.style.left).not.toBe(secondCard.style.left);
    expect(screen.getByTestId("block-43")).not.toHaveAccessibleName(/schedule conflict/);
  });

  it("shows redraw button", () => {
    render(
      <ScheduleGrid date="2026-07-01" blocks={[]} onBlocksChange={vi.fn()} />
    );
    expect(screen.getByText("Redraw from now")).toBeInTheDocument();
  });

  it("data-block guard: pointerdown on an existing block does not create a new block", async () => {
    const { api } = await import("../src/api/client");
    const onBlocksChange = vi.fn();
    const block = createdBlock({ id: 42 });
    render(
      <ScheduleGrid
        date="2026-07-01"
        blocks={[block]}
        onBlocksChange={onBlocksChange}
      />
    );

    const blockEl = screen.getByTestId("block-42");
    expect(blockEl.hasAttribute("data-block")).toBe(true);

    act(() => {
      firePointer(blockEl, "pointerdown", { clientY: 50, pointerId: 1 });
    });
    act(() => {
      firePointer(blockEl, "pointerup", { clientY: 50, pointerId: 1 });
    });

    await waitFor(() => {
      expect(api.createBlock).not.toHaveBeenCalled();
    });
    expect(onBlocksChange).not.toHaveBeenCalled();
  });

  it("click in empty space creates a 60-min default block and opens edit modal", async () => {
    const { api } = await import("../src/api/client");
    const onBlocksChange = vi.fn();
    render(
      <ScheduleGrid
        date="2026-07-01"
        blocks={[]}
        onBlocksChange={onBlocksChange}
      />
    );

    const grid = screen.getByTestId("schedule-grid");
    // Press without any move → should treat as a click.
    act(() => {
      firePointer(grid, "pointerdown", { clientY: 80, pointerId: 1 });
    });
    act(() => {
      firePointer(grid, "pointerup", { clientY: 80, pointerId: 1 });
    });

    await waitFor(() => {
      expect(api.createBlock).toHaveBeenCalledTimes(1);
    });
    // Should auto-open the edit modal (title input visible).
    await waitFor(() => {
      expect(screen.getByTestId("edit-modal")).toBeInTheDocument();
    });
    // Modal contains duration, title, date, times, category, status, notes.
    expect(screen.getByTestId("edit-title")).toBeInTheDocument();
    expect(screen.getByTestId("edit-date")).toBeInTheDocument();
    expect(screen.getByTestId("edit-start")).toBeInTheDocument();
    expect(screen.getByTestId("edit-end")).toBeInTheDocument();
    expect(screen.getByTestId("edit-notes")).toBeInTheDocument();
    expect(screen.getByTestId("edit-duration")).toBeInTheDocument();
  });

  it("save edit sends title, times-as-UTC, category, status and notes", async () => {
    const { api } = await import("../src/api/client");
    const block = createdBlock({
      id: 42,
      title: "Original",
      notes: "",
      start_utc: "2026-07-01T08:00:00.000Z",
      end_utc: "2026-07-01T09:00:00.000Z",
    });
    const onBlocksChange = vi.fn();
    render(
      <ScheduleGrid
        date="2026-07-01"
        blocks={[block]}
        onBlocksChange={onBlocksChange}
      />
    );

    // Open the edit modal by clicking the block body.
    fireEvent.click(screen.getByTestId("block-42"));
    expect(screen.getByTestId("edit-modal")).toBeInTheDocument();

    fireEvent.change(screen.getByTestId("edit-title"), {
      target: { value: "Updated title" },
    });
    fireEvent.change(screen.getByTestId("edit-notes"), {
      target: { value: "Some notes" },
    });
    fireEvent.click(screen.getByRole("radio", { name: /Deep work/ }));
    fireEvent.click(screen.getByRole("radio", { name: "Done" }));
    fireEvent.change(screen.getByTestId("edit-start"), {
      target: { value: "09:00" },
    });
    fireEvent.change(screen.getByTestId("edit-end"), {
      target: { value: "10:30" },
    });

    fireEvent.click(screen.getByTestId("edit-save"));

    await waitFor(() => {
      expect(api.updateBlock).toHaveBeenCalled();
    });
    const [id, body] = (api.updateBlock as unknown as ReturnType<typeof vi.fn>).mock.calls[0];
    expect(id).toBe(42);
    expect(body.title).toBe("Updated title");
    expect(body.notes).toBe("Some notes");
    expect(body.category).toBe("deep");
    expect(body.status).toBe("done");
    expect(typeof body.start_utc).toBe("string");
    expect(typeof body.end_utc).toBe("string");
  });

  it("save edit disables the Save button when end <= start", async () => {
    const block = createdBlock({
      id: 42,
      start_utc: "2026-07-01T08:00:00.000Z",
      end_utc: "2026-07-01T09:00:00.000Z",
    });
    render(
      <ScheduleGrid
        date="2026-07-01"
        blocks={[block]}
        onBlocksChange={vi.fn()}
      />
    );

    fireEvent.click(screen.getByTestId("block-42"));
    fireEvent.change(screen.getByTestId("edit-start"), {
      target: { value: "10:00" },
    });
    fireEvent.change(screen.getByTestId("edit-end"), {
      target: { value: "09:00" },
    });

    const save = screen.getByTestId("edit-save") as HTMLButtonElement;
    expect(save.disabled).toBe(true);
  });

  it("delete button inside a block removes the block from the list", async () => {
    const { api } = await import("../src/api/client");
    const onBlocksChange = vi.fn();
    const block = createdBlock({ id: 42 });
    render(
      <ScheduleGrid
        date="2026-07-01"
        blocks={[block]}
        onBlocksChange={onBlocksChange}
      />
    );

    const blockEl = screen.getByTestId("block-42");
    const deleteBtn = blockEl.querySelector(
      'button[aria-label="Delete block"]'
    ) as HTMLButtonElement;
    expect(deleteBtn).toBeTruthy();
    fireEvent.click(deleteBtn);

    await waitFor(() => {
      expect(api.deleteBlock).toHaveBeenCalledWith(42);
    });
    expect(onBlocksChange).toHaveBeenCalledWith([]);
  });

  it("resize handles do not trigger the grid's create handler", async () => {
    const { api } = await import("../src/api/client");
    const block = createdBlock({
      id: 42,
      start_utc: "2026-07-01T08:00:00.000Z",
      end_utc: "2026-07-01T09:00:00.000Z",
    });
    render(
      <ScheduleGrid
        date="2026-07-01"
        blocks={[block]}
        onBlocksChange={vi.fn()}
      />
    );

    const blockEl = screen.getByTestId("block-42");
    // The top resize handle is the first child div with cursor-ns-resize.
    const resizeHandles = blockEl.querySelectorAll(".cursor-ns-resize");
    expect(resizeHandles.length).toBe(2);
    const topHandle = resizeHandles[0] as HTMLElement;

    act(() => {
      firePointer(topHandle, "pointerdown", { clientY: 50, pointerId: 1 });
    });
    act(() => {
      firePointer(topHandle, "pointermove", { clientY: 70, pointerId: 1 });
    });
    act(() => {
      firePointer(topHandle, "pointerup", { clientY: 70, pointerId: 1 });
    });

    // A resize is treated as a move by the hook, not a create — so
    // createBlock must not fire, but updateBlock may.
    expect(api.createBlock).not.toHaveBeenCalled();
  });

  it("edit modal delete confirm flow removes the block", async () => {
    const { api } = await import("../src/api/client");
    const onBlocksChange = vi.fn();
    const block = createdBlock({ id: 42 });
    render(
      <ScheduleGrid
        date="2026-07-01"
        blocks={[block]}
        onBlocksChange={onBlocksChange}
      />
    );

    fireEvent.click(screen.getByTestId("block-42"));
    fireEvent.click(screen.getByTestId("edit-delete"));
    fireEvent.click(screen.getByTestId("edit-delete-confirm"));

    await waitFor(() => {
      expect(api.deleteBlock).toHaveBeenCalledWith(42);
    });
    expect(onBlocksChange).toHaveBeenCalledWith([]);
  });

  it("dropping an inbox item promotes it to a block titled with the item text", async () => {
    const { api } = await import("../src/api/client");
    const onBlocksChange = vi.fn();
    const onInboxPromoted = vi.fn();
    render(
      <ScheduleGrid
        date="2026-07-01"
        blocks={[]}
        onBlocksChange={onBlocksChange}
        onInboxPromoted={onInboxPromoted}
      />
    );
    const payload = JSON.stringify({ id: 7, text: "Call the supplier" });
    const grid = screen.getByTestId("schedule-grid");
    const drop = createEvent.drop(grid, {
      dataTransfer: {
        types: ["application/x-timeblock-inbox"],
        getData: (type: string) => (type === "application/x-timeblock-inbox" ? payload : ""),
      },
    });
    // jsdom has no DragEvent, so clientY has to be attached by hand.
    Object.defineProperty(drop, "clientY", { value: 0 });
    fireEvent(grid, drop);
    await waitFor(() => expect(onInboxPromoted).toHaveBeenCalled());
    const [id, body] = (api.promoteInbox as unknown as ReturnType<typeof vi.fn>).mock.calls[0];
    expect(id).toBe(7);
    expect(body.title).toBe("Call the supplier");
    expect(onInboxPromoted.mock.calls[0][0]).toBe(7);
    // Nothing is left armed: a later click creates an ordinary block.
    expect(api.createBlock).not.toHaveBeenCalled();
  });

  it("saves a date move by re-fetching the day bundle", async () => {
    const { api } = await import("../src/api/client");
    const refresh = vi.fn().mockResolvedValue(undefined);
    const onBlocksChange = vi.fn();
    const block = createdBlock({
      id: 42,
      start_utc: "2026-07-01T08:00:00.000Z",
      end_utc: "2026-07-01T09:00:00.000Z",
    });
    render(
      <ScheduleGrid
        date="2026-07-01"
        blocks={[block]}
        onBlocksChange={onBlocksChange}
        refresh={refresh}
      />
    );

    fireEvent.click(screen.getByTestId("block-42"));
    fireEvent.change(screen.getByTestId("edit-date"), {
      target: { value: "2026-07-02" },
    });
    fireEvent.click(screen.getByTestId("edit-save"));

    await waitFor(() => {
      expect(api.updateBlock).toHaveBeenCalled();
    });
    const [, body] = (api.updateBlock as unknown as ReturnType<typeof vi.fn>).mock.calls[0];
    expect(body.date).toBe("2026-07-02");
    await waitFor(() => {
      expect(refresh).toHaveBeenCalled();
    });
  });
});
