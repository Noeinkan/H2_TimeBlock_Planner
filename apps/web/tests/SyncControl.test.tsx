import { describe, expect, it, vi, beforeEach } from "vitest";
import { render, screen, fireEvent, waitFor } from "@testing-library/react";
import { SyncControl } from "../src/components/SyncControl";

const status = {
  last_synced_at: null,
  pull_pending: 2,
  push_pending: 1,
  providers: [
    { id: "linear", label: "Linear", configured: true, connected: true, mode: "two-way" as const },
    { id: "gmail", label: "Gmail", configured: false, connected: false, mode: "pull" as const },
    { id: "outlook", label: "Outlook", configured: true, connected: false, mode: "pull" as const },
  ],
};

vi.mock("../src/api/client", () => ({
  api: {
    syncStatus: vi.fn(),
    syncPull: vi.fn(),
    syncPush: vi.fn(),
  },
}));

describe("SyncControl", () => {
  beforeEach(async () => {
    const { api } = await import("../src/api/client");
    vi.mocked(api.syncStatus).mockResolvedValue(status);
    vi.mocked(api.syncPull).mockResolvedValue({
      ...status,
      pull_pending: 0,
      summary: ["Added ENG-9 to today's inbox.", "Gmail not connected — skipped."],
    });
    vi.mocked(api.syncPush).mockReset();
  });

  it("shows pull and push counts and an unconfigured provider", async () => {
    render(<SyncControl onToast={vi.fn()} />);
    expect(await screen.findByTestId("sync-pull")).toHaveTextContent("2");
    expect(screen.getByTestId("sync-push")).toHaveTextContent("1");
    expect(screen.getByText(/Gmail not connected/)).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Connect Outlook" })).toHaveAttribute(
      "href",
      "/api/sync/connect/outlook"
    );
    expect(screen.queryByRole("link", { name: "Connect Gmail" })).not.toBeInTheDocument();
  });

  it("pulls and toasts the summary", async () => {
    const onToast = vi.fn();
    const onSynced = vi.fn();
    render(<SyncControl onToast={onToast} onSynced={onSynced} />);
    fireEvent.click(await screen.findByTestId("sync-pull"));
    await waitFor(() => {
      expect(onToast).toHaveBeenCalledWith(expect.stringContaining("ENG-9"), "info");
    });
    expect(onSynced).toHaveBeenCalled();
    expect(screen.getByTestId("sync-pull")).toHaveTextContent("0");
  });
});