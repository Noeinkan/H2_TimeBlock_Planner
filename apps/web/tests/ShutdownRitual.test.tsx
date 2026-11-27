import { describe, expect, it, vi } from "vitest";
import { render, screen, fireEvent, waitFor } from "@testing-library/react";
import { ShutdownRitual } from "../src/components/SidePanel/ShutdownRitual";

vi.mock("../src/api/client", () => ({
  api: {
    shutdown: vi.fn().mockResolvedValue({
      ok: true,
      warnings: ["Inbox has 1 untriaged item(s)"],
      streak: 3,
    }),
  },
}));

describe("ShutdownRitual", () => {
  it("shows warnings then confirm", async () => {
    const onComplete = vi.fn();
    render(<ShutdownRitual date="2026-07-01" done={false} onComplete={onComplete} />);
    fireEvent.click(screen.getByText("Shutdown complete"));
    await waitFor(() => {
      expect(screen.getByText(/Warnings/)).toBeInTheDocument();
    });
    expect(onComplete).not.toHaveBeenCalled();
    fireEvent.click(screen.getByText("Confirm shutdown anyway"));
    await waitFor(() => {
      expect(onComplete).toHaveBeenCalledWith(3);
    });
  });
});
