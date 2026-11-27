import { describe, expect, it, vi, beforeEach } from "vitest";
import { render, screen, fireEvent, waitFor, act } from "@testing-library/react";
import { MultiDayScheduleGrid as ScheduleGrid } from "../src/components/ScheduleGrid/MultiDayScheduleGrid";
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
      })
    ),
    updateBlock: vi.fn().mockImplementation((id: number, body: Record<string, unknown>) =>
      Promise.resolve({
        id,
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
    promoteInbox: vi.fn(),
    getDay: vi.fn().mockImplementation((d: string) =>
      Promise.resolve({
        date: d,
        blocks: [],
        top_priorities: [],
        inbox: [],
        notes: "",
        grateful: "",
        shutdown: { done: false, at: null },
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
  opts: { clientY: number; clientX?: number; pointerId: number; pointerType?: string }
) {
  const ev = new Event(type, { bubbles: true, cancelable: true }) as unknown as {
    clientY: number;
    clientX: number;
    pointerId: number;
    pointerType: string;
  };
  Object.defineProperty(ev, "clientY", { value: opts.clientY, configurable: true });
  if (opts.clientX != null) {
    Object.defineProperty(ev, "clientX", { value: opts.clientX, configurable: true });
  }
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

  it("renders grid", () => {
    render(
      <ScheduleGrid
        date="2026-07-01"
        blocks={existingBlocks}
        onBlocksChange={vi.fn()}
        onToast={vi.fn()}
      />
    );
    expect(screen.getByTestId("schedule-grid")).toBeInTheDocument();
  });

  it("marks overlapping events in the same day column and allows saving them", async () => {
    const { api } = await import("../src/api/client");
    const first = createdBlock({ id: 41, title: "Meeting" });
    const second = createdBlock({
      id: 42,
      title: "Review",
      start_utc: "2026-07-01T09:00:00Z",
      end_utc: "2026-07-01T10:00:00Z",
    });
    render(
      <ScheduleGrid date="2026-07-01" blocks={[first, second]} onBlocksChange={vi.fn()} onToast={vi.fn()} />
    );
    const meeting = screen.getByTestId("block-41");
    const review = screen.getByTestId("block-42");
    expect(meeting).toHaveAccessibleName(/schedule conflict/);
    expect(review).toHaveAccessibleName(/schedule conflict/);
    expect(meeting.style.left).not.toBe(review.style.left);

    fireEvent.click(review);
    expect(screen.getByText(/Overlaps with.*Meeting/)).toBeInTheDocument();
    fireEvent.click(screen.getByTestId("edit-save"));
    await waitFor(() => expect(api.updateBlock).toHaveBeenCalledWith(42, expect.anything()));
  });

  it("shows redraw button", () => {
    render(
      <ScheduleGrid date="2026-07-01" blocks={[]} onBlocksChange={vi.fn()} onToast={vi.fn()} />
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
        onToast={vi.fn()}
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
        onToast={vi.fn()}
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
        onToast={vi.fn()}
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
    fireEvent.change(screen.getByTestId("edit-category"), {
      target: { value: "deep" },
    });
    fireEvent.change(screen.getByTestId("edit-status"), {
      target: { value: "done" },
    });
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
        onToast={vi.fn()}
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
        onToast={vi.fn()}
      />
    );

    const blockEl = screen.getByTestId("block-42");
    const deleteBtn = blockEl.querySelector(
      'button[aria-label="Delete block"]'
    ) as HTMLButtonElement;
    expect(deleteBtn).toBeTruthy();
    expect(deleteBtn.className).not.toContain("opacity-0");
    fireEvent.click(deleteBtn);

    await waitFor(() => {
      expect(api.deleteBlock).toHaveBeenCalledWith(42);
    });
    expect(onBlocksChange).toHaveBeenCalledWith([], "2026-07-01");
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
        onToast={vi.fn()}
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

  it("edit modal deletes immediately and offers undo instead of a confirm step", async () => {
    const { api } = await import("../src/api/client");
    const onBlocksChange = vi.fn();
    const onToast = vi.fn();
    const block = createdBlock({ id: 42, title: "Focus" });
    render(
      <ScheduleGrid
        date="2026-07-01"
        blocks={[block]}
        onBlocksChange={onBlocksChange}
        onToast={onToast}
      />
    );

    fireEvent.click(screen.getByTestId("block-42"));
    expect(screen.queryByTestId("edit-delete-confirm")).not.toBeInTheDocument();
    fireEvent.click(screen.getByTestId("edit-delete"));

    await waitFor(() => {
      expect(api.deleteBlock).toHaveBeenCalledWith(42);
    });
    expect(onBlocksChange).toHaveBeenCalledWith([], "2026-07-01");
    const undo = onToast.mock.calls.find((call) => call[2]?.label === "Undo");
    expect(undo?.[0]).toContain("Focus");
    await act(async () => {
      await undo?.[2].onClick();
    });
    await waitFor(() => {
      expect(api.createBlock).toHaveBeenCalled();
    });
    const body = (api.createBlock as unknown as ReturnType<typeof vi.fn>).mock.calls.at(-1)?.[0];
    expect(body.title).toBe("Focus");
    expect(body.date).toBe("2026-07-01");
    expect(onBlocksChange).toHaveBeenCalledWith(
      expect.arrayContaining([expect.objectContaining({ title: "Focus" })]),
      "2026-07-01"
    );
  });

  it("does not delete when Backspace is pressed inside the title field", async () => {
    const { api } = await import("../src/api/client");
    const block = createdBlock({ id: 42 });
    render(
      <ScheduleGrid
        date="2026-07-01"
        blocks={[block]}
        onBlocksChange={vi.fn()}
        onToast={vi.fn()}
      />
    );

    fireEvent.click(screen.getByTestId("block-42"));
    fireEvent.keyDown(screen.getByTestId("edit-title"), { key: "Backspace" });
    expect(api.deleteBlock).not.toHaveBeenCalled();
  });

  it("deletes the selected block when Delete is pressed after the editor closes", async () => {
    const { api } = await import("../src/api/client");
    const block = createdBlock({ id: 42 });
    render(
      <>
        <button type="button">Outside</button>
        <ScheduleGrid
          date="2026-07-01"
          blocks={[block]}
          onBlocksChange={vi.fn()}
          onToast={vi.fn()}
        />
      </>
    );

    fireEvent.click(screen.getByTestId("block-42"));
    fireEvent.keyDown(screen.getByRole("button", { name: "Outside" }), { key: "Delete" });
    expect(api.deleteBlock).not.toHaveBeenCalled();

    fireEvent.click(screen.getByRole("button", { name: "Close" }));
    expect(screen.queryByTestId("edit-modal")).not.toBeInTheDocument();
    fireEvent.keyDown(document.body, { key: "Backspace" });
    await waitFor(() => {
      expect(api.deleteBlock).toHaveBeenCalledWith(42);
    });
  });

  it("deletes the selected block when Delete is pressed on it", async () => {
    const { api } = await import("../src/api/client");
    const block = createdBlock({ id: 42 });
    render(
      <ScheduleGrid
        date="2026-07-01"
        blocks={[block]}
        onBlocksChange={vi.fn()}
        onToast={vi.fn()}
      />
    );

    fireEvent.click(screen.getByTestId("block-42"));
    fireEvent.keyDown(screen.getByTestId("block-42"), { key: "Delete" });
    await waitFor(() => {
      expect(api.deleteBlock).toHaveBeenCalledWith(42);
    });
  });

  it("a press without movement does not patch the block", async () => {
    const { api } = await import("../src/api/client");
    const block = createdBlock({ id: 42 });
    render(
      <ScheduleGrid
        date="2026-07-01"
        blocks={[block]}
        onBlocksChange={vi.fn()}
        onToast={vi.fn()}
      />
    );

    const grid = screen.getByTestId("schedule-grid");
    act(() => {
      firePointer(screen.getByTestId("block-body-42"), "pointerdown", {
        clientY: 80,
        pointerId: 1,
      });
    });
    act(() => {
      firePointer(grid, "pointerup", { clientY: 80, pointerId: 1 });
    });
    await waitFor(() => {
      expect(api.createBlock).not.toHaveBeenCalled();
    });
    expect(api.updateBlock).not.toHaveBeenCalled();
  });

  it("drags a block onto the next day and shows a snapped preview", async () => {
    const { api } = await import("../src/api/client");
    const onBlocksChange = vi.fn();
    const block = createdBlock({
      id: 42,
      title: "Deep work",
      start_utc: "2026-07-01T08:00:00.000Z",
      end_utc: "2026-07-01T09:00:00.000Z",
    });
    render(
      <ScheduleGrid
        date="2026-07-01"
        blocks={[block]}
        onBlocksChange={onBlocksChange}
        onToast={vi.fn()}
      />
    );

    fireEvent.click(screen.getByTestId("view-3day"));
    await waitFor(() => {
      expect(screen.getAllByTestId("day-header")).toHaveLength(3);
    });
    const cols = screen.getByTestId("day-columns");
    vi.spyOn(cols, "getBoundingClientRect").mockReturnValue({
      left: 0,
      top: 0,
      width: 300,
      height: 800,
      right: 300,
      bottom: 800,
      x: 0,
      y: 0,
      toJSON() {
        return {};
      },
    } as DOMRect);

    const grid = screen.getByTestId("schedule-grid");
    act(() => {
      firePointer(screen.getByTestId("block-body-42"), "pointerdown", {
        clientY: 120,
        clientX: 150,
        pointerId: 1,
      });
    });
    act(() => {
      firePointer(grid, "pointermove", { clientY: 180, clientX: 250, pointerId: 1 });
    });
    const ghost = screen.getByTestId("ghost-block");
    expect(ghost.textContent).toMatch(/Deep work/);
    expect(ghost.textContent).toMatch(/\d{2}:\d{2}/);

    act(() => {
      firePointer(grid, "pointerup", { clientY: 180, clientX: 250, pointerId: 1 });
    });

    await waitFor(() => {
      expect(api.updateBlock).toHaveBeenCalled();
    });
    const [id, body] = (api.updateBlock as unknown as ReturnType<typeof vi.fn>).mock.calls[0];
    expect(id).toBe(42);
    expect(body.date).toBe("2026-07-02");
    expect(onBlocksChange).toHaveBeenCalledWith([], "2026-07-01");
  });

  it("week view lists Monday through Sunday of the anchor week", async () => {
    const { api } = await import("../src/api/client");
    render(
      <ScheduleGrid
        date="2026-07-01"
        blocks={[]}
        onBlocksChange={vi.fn()}
        onToast={vi.fn()}
      />
    );
    fireEvent.click(screen.getByTestId("view-week"));
    const headers = screen.getAllByTestId("day-header");
    expect(headers).toHaveLength(7);
    await waitFor(() => {
      expect(api.getDay).toHaveBeenCalled();
    });
    expect(headers.map((el) => el.getAttribute("data-date"))).toEqual([
      "2026-06-29",
      "2026-06-30",
      "2026-07-01",
      "2026-07-02",
      "2026-07-03",
      "2026-07-04",
      "2026-07-05",
    ]);
  });

  it("moving a block to another day ignores same-day overlap", async () => {
    const { api } = await import("../src/api/client");
    const blocks = [
      createdBlock({
        id: 1,
        title: "Morning",
        start_utc: "2026-07-01T08:00:00.000Z",
        end_utc: "2026-07-01T09:00:00.000Z",
      }),
      createdBlock({
        id: 42,
        title: "Later",
        start_utc: "2026-07-01T09:00:00.000Z",
        end_utc: "2026-07-01T10:00:00.000Z",
      }),
    ];
    render(
      <ScheduleGrid
        date="2026-07-01"
        blocks={blocks}
        onBlocksChange={vi.fn()}
        onToast={vi.fn()}
        refresh={vi.fn().mockResolvedValue(undefined)}
      />
    );

    fireEvent.click(screen.getByTestId("block-42"));
    fireEvent.change(screen.getByTestId("edit-date"), {
      target: { value: "2026-07-02" },
    });
    fireEvent.change(screen.getByTestId("edit-start"), { target: { value: "09:00" } });
    fireEvent.change(screen.getByTestId("edit-end"), { target: { value: "10:00" } });
    fireEvent.click(screen.getByTestId("edit-save"));

    await waitFor(() => {
      expect(api.updateBlock).toHaveBeenCalled();
    });
    const [, body] = (api.updateBlock as unknown as ReturnType<typeof vi.fn>).mock.calls[0];
    expect(body.date).toBe("2026-07-02");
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
        onToast={vi.fn()}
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

  it("creates a linked block when a Linear issue is dropped on the grid", async () => {
    const { api } = await import("../src/api/client");
    const onToast = vi.fn();
    render(
      <ScheduleGrid date="2026-07-01" blocks={[]} onBlocksChange={vi.fn()} onToast={onToast} />
    );
    const cols = screen.getByTestId("day-columns");
    vi.spyOn(cols, "getBoundingClientRect").mockReturnValue({
      left: 0,
      top: 0,
      width: 200,
      height: 400,
      right: 200,
      bottom: 400,
      x: 0,
      y: 0,
      toJSON() {
        return {};
      },
    } as DOMRect);

    window.dispatchEvent(
      new CustomEvent("tb-linear-drop", {
        detail: {
          issue: {
            id: "issue-1",
            identifier: "ENG-2",
            title: "Proxy the key",
            url: "https://linear.app/issue/ENG-2",
            state: { id: "s", name: "Todo", type: "unstarted" },
            team_id: "team-1",
            children: [],
          },
          clientX: 20,
          clientY: 40,
        },
      })
    );

    await waitFor(() => {
      expect(api.createBlock).toHaveBeenCalled();
    });
    const body = (api.createBlock as unknown as ReturnType<typeof vi.fn>).mock.calls.at(-1)?.[0];
    expect(body.linear_issue_id).toBe("issue-1");
    expect(body.linear_identifier).toBe("ENG-2");
    expect(body.title).toBe("Proxy the key");
    expect(body.category).toBe("deep");
    expect(body.date).toBe("2026-07-01");
    expect(onToast).not.toHaveBeenCalledWith("Drop the issue on the schedule", "info");
  });
});
