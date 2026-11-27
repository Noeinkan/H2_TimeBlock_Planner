import { describe, expect, it, vi, beforeEach } from "vitest";
import { render, screen, fireEvent, waitFor } from "@testing-library/react";
import { LinearIssues } from "../src/components/SidePanel/LinearIssues";
import type { LinearIssue } from "../src/types";

const child: LinearIssue = {
  id: "child",
  identifier: "ENG-2",
  title: "Write the proxy",
  url: "https://linear.app/issue/ENG-2",
  state: { id: "s2", name: "Todo", type: "unstarted" },
  team_id: "team-1",
  children: [],
};

const parent: LinearIssue = {
  id: "parent",
  identifier: "ENG-1",
  title: "Planner",
  url: "https://linear.app/issue/ENG-1",
  state: { id: "s1", name: "In Progress", type: "started" },
  team_id: "team-1",
  children: [child],
};

vi.mock("../src/api/client", () => ({
  api: {
    linearIssues: vi.fn(),
    linearCreateSubissue: vi.fn().mockResolvedValue({}),
    linearMoveParent: vi.fn().mockResolvedValue({}),
    linearClose: vi.fn().mockResolvedValue({}),
  },
  ApiError: class extends Error {
    status = 400;
  },
}));

describe("LinearIssues", () => {
  beforeEach(async () => {
    const { api } = await import("../src/api/client");
    vi.mocked(api.linearIssues).mockReset();
    vi.mocked(api.linearCreateSubissue).mockClear();
    vi.mocked(api.linearClose).mockClear();
  });

  it("explains a missing API key without blocking the panel", async () => {
    const { api } = await import("../src/api/client");
    vi.mocked(api.linearIssues).mockResolvedValue({
      configured: false,
      issues: [],
      detail: "LINEAR_API_KEY is not set",
    });
    render(<LinearIssues />);
    expect(await screen.findByTestId("linear-unconfigured")).toHaveTextContent("LINEAR_API_KEY");
  });

  it("nests a sub-issue under its parent and can collapse it", async () => {
    const { api } = await import("../src/api/client");
    vi.mocked(api.linearIssues).mockResolvedValue({
      configured: true,
      issues: [parent],
      detail: null,
    });
    render(<LinearIssues />);
    expect(await screen.findByText("Write the proxy")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "ENG-2" })).toHaveAttribute(
      "href",
      "https://linear.app/issue/ENG-2"
    );
    expect(screen.getByText("In Progress")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Collapse sub-issues" }));
    expect(screen.queryByText("Write the proxy")).not.toBeInTheDocument();
  });

  it("shows a linear error and keeps the section usable", async () => {
    const { api } = await import("../src/api/client");
    vi.mocked(api.linearIssues).mockResolvedValue({
      configured: true,
      issues: [],
      detail: "Linear is unreachable",
    });
    render(<LinearIssues />);
    expect(await screen.findByTestId("linear-error")).toHaveTextContent("unreachable");
    expect(screen.getByText(/planner still works/i)).toBeInTheDocument();
  });

  it("drags an issue onto the calendar with a pointer", async () => {
    const { api } = await import("../src/api/client");
    vi.mocked(api.linearIssues).mockResolvedValue({
      configured: true,
      issues: [parent],
      detail: null,
    });
    const dropped = vi.fn();
    window.addEventListener("tb-linear-drop", dropped);
    render(<LinearIssues />);
    const row = await screen.findByTestId("linear-issue-ENG-2");
    const point = (
      type: "pointerdown" | "pointermove" | "pointerup",
      clientX: number,
      clientY: number
    ) => {
      const ev = new Event(type, { bubbles: true, cancelable: true });
      Object.defineProperty(ev, "clientX", { value: clientX });
      Object.defineProperty(ev, "clientY", { value: clientY });
      Object.defineProperty(ev, "pointerId", { value: 1 });
      Object.defineProperty(ev, "pointerType", { value: "mouse" });
      Object.defineProperty(ev, "button", { value: 0 });
      row.dispatchEvent(ev);
    };
    point("pointerdown", 10, 10);
    point("pointermove", 40, 30);
    point("pointerup", 80, 90);
    expect(dropped).toHaveBeenCalled();
    const detail = (dropped.mock.calls[0][0] as CustomEvent).detail;
    expect(detail.issue.identifier).toBe("ENG-2");
    expect(detail.clientX).toBe(80);
    expect(detail.clientY).toBe(90);
    window.removeEventListener("tb-linear-drop", dropped);
  });

  it("creates a sub-issue only when the user submits the form", async () => {
    const { api } = await import("../src/api/client");
    vi.mocked(api.linearIssues).mockResolvedValue({
      configured: true,
      issues: [{ ...parent, children: [] }],
      detail: null,
    });
    render(<LinearIssues />);
    fireEvent.click(await screen.findByRole("button", { name: "Sub-issue" }));
    fireEvent.change(screen.getByLabelText("Sub-issue title"), { target: { value: "Notes" } });
    fireEvent.click(screen.getByRole("button", { name: "Add" }));
    await waitFor(() => {
      expect(api.linearCreateSubissue).toHaveBeenCalledWith({
        title: "Notes",
        parent_id: "parent",
        team_id: "team-1",
      });
    });
  });
});