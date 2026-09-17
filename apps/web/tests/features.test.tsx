import { beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { api } from "../src/api/client";
import { TemplatesDialog } from "../src/components/Templates/TemplatesDialog";
import { WeekView } from "../src/components/Week/WeekView";
import { formatWeekRange, startOfWeek } from "../src/lib/dates";
import type { Block, DayBundle, DayTemplate, WeekDay } from "../src/types";

vi.mock("../src/api/client", () => ({
  api: {
    listTemplates: vi.fn(),
    createTemplate: vi.fn(),
    deleteTemplate: vi.fn().mockResolvedValue(undefined),
    applyTemplate: vi.fn(),
  },
  errorMessage: (e: unknown, fallback: string) => (e instanceof Error && e.message) || fallback,
}));

const mocked = api as unknown as Record<string, ReturnType<typeof vi.fn>>;

const block: Block = {
  id: 1,
  day_id: 1,
  start_utc: "2026-01-15T09:00:00Z",
  end_utc: "2026-01-15T10:30:00Z",
  title: "Deep work",
  category: "deep",
  notes: "",
  status: "planned",
};

const officeDay: DayTemplate = {
  id: 7,
  name: "Office day",
  created_at: "2026-01-01T00:00:00Z",
  blocks: [
    { start_minute: 540, end_minute: 630, title: "Deep work", category: "deep", notes: "" },
    { start_minute: 720, end_minute: 765, title: "Lunch", category: "break", notes: "" },
  ],
};

describe("date helpers", () => {
  it("finds the Monday of a week and formats the range", () => {
    expect(startOfWeek("2026-09-17")).toBe("2026-09-14"); // Thursday
    expect(startOfWeek("2026-09-20")).toBe("2026-09-14"); // Sunday belongs to the week before
    expect(startOfWeek("2026-09-14")).toBe("2026-09-14");
    expect(formatWeekRange("2026-09-14")).toMatch(/^14 – 20 Sept?$/);
    expect(formatWeekRange("2026-09-28")).toMatch(/^28 Sept? – 4 Oct$/);
  });
});

describe("TemplatesDialog", () => {
  beforeEach(() => Object.values(mocked).forEach((fn) => fn.mockReset?.()));

  it("lists templates and applies one to the day", async () => {
    mocked.listTemplates.mockResolvedValue([officeDay]);
    const bundle = { date: "2026-01-15", blocks: [block] } as DayBundle;
    mocked.applyTemplate.mockResolvedValue({ bundle, created: 1, skipped: 1 });
    const onApplied = vi.fn();
    const onClose = vi.fn();
    render(<TemplatesDialog open onClose={onClose} date="2026-01-15" blocks={[]} onApplied={onApplied} />);

    expect(await screen.findByText("Office day")).toBeInTheDocument();
    expect(screen.getByText(/2 blocks · 09:00–12:45/)).toBeInTheDocument();
    expect(screen.getByText(/no blocks yet/i)).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Apply" }));
    await waitFor(() => expect(onApplied).toHaveBeenCalledWith(bundle));
    expect(mocked.applyTemplate).toHaveBeenCalledWith(7, "2026-01-15");
    expect(onClose).toHaveBeenCalled();
  });

  it("saves the current day under a name and shows server errors", async () => {
    mocked.listTemplates.mockResolvedValue([]);
    mocked.createTemplate.mockRejectedValueOnce(new Error("A template with that name already exists"));
    render(<TemplatesDialog open onClose={vi.fn()} date="2026-01-15" blocks={[block]} onApplied={vi.fn()} />);
    await screen.findByText(/No templates yet/);

    fireEvent.change(screen.getByLabelText("Template name"), { target: { value: "Office day" } });
    fireEvent.click(screen.getByRole("button", { name: "Save" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("already exists");

    mocked.createTemplate.mockResolvedValueOnce(officeDay);
    fireEvent.click(screen.getByRole("button", { name: "Save" }));
    expect(await screen.findByText("Office day")).toBeInTheDocument();
    expect(mocked.createTemplate).toHaveBeenLastCalledWith("Office day", "2026-01-15");
  });

  it("asks before deleting a template", async () => {
    mocked.listTemplates.mockResolvedValue([officeDay]);
    render(<TemplatesDialog open onClose={vi.fn()} date="2026-01-15" blocks={[]} onApplied={vi.fn()} />);
    fireEvent.click(await screen.findByRole("button", { name: 'Delete template "Office day"' }));
    expect(mocked.deleteTemplate).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: "Delete" }));
    await waitFor(() => expect(screen.queryByText("Office day")).toBeNull());
    expect(mocked.deleteTemplate).toHaveBeenCalledWith(7);
  });
});

describe("WeekView", () => {
  const days: WeekDay[] = Array.from({ length: 7 }, (_, i) => ({
    date: `2026-01-${String(12 + i).padStart(2, "0")}`,
    blocks: i === 3 ? [block, { ...block, id: 2, title: "Skipped thing", status: "skipped" }] : [],
    shutdown_done: i < 2,
    deep_planned_hours: i === 3 ? 1.5 : 0,
    deep_done_hours: 0,
  }));

  it("summarises the week and opens a day on click", () => {
    const onOpenDay = vi.fn();
    render(<WeekView days={days} error={null} onRetry={vi.fn()} today="2026-01-15" onOpenDay={onOpenDay} />);
    expect(screen.getByText(/Deep work 0.0 \/ 1.5 h · 2 of 7 days shut down/)).toBeInTheDocument();

    const thursday = screen.getByRole("button", { name: "Open Thu 15, today" });
    expect(within(thursday).getByText("0.0/1.5h deep")).toBeInTheDocument();
    fireEvent.click(screen.getByText("Deep work"));
    expect(onOpenDay).toHaveBeenCalledWith("2026-01-15");
    expect(screen.getAllByText("Nothing planned")).toHaveLength(6);
  });

  it("shows the error with a retry", () => {
    const onRetry = vi.fn();
    render(<WeekView days={null} error="Offline" onRetry={onRetry} today="2026-01-15" onOpenDay={vi.fn()} />);
    fireEvent.click(screen.getByRole("button", { name: "Try again" }));
    expect(onRetry).toHaveBeenCalled();
  });
});
