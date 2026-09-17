import { beforeEach, describe, expect, it, vi } from "vitest";
import { render, screen, fireEvent, waitFor } from "@testing-library/react";
import { ShutdownRitual } from "../src/components/SidePanel/ShutdownRitual";
import { api } from "../src/api/client";

vi.mock("../src/api/client", () => ({
  api: { shutdown: vi.fn() },
  errorMessage: (_e: unknown, fallback: string) => fallback,
}));

const shutdown = api.shutdown as unknown as ReturnType<typeof vi.fn>;

describe("ShutdownRitual", () => {
  beforeEach(() => shutdown.mockReset());

  it("shows warnings without recording, then records on confirm", async () => {
    shutdown
      .mockResolvedValueOnce({ ok: false, warnings: ["Inbox has 1 untriaged item(s)"], streak: 2 })
      .mockResolvedValueOnce({ ok: true, warnings: [], streak: 3 });
    const onComplete = vi.fn();
    render(<ShutdownRitual date="2026-07-01" done={false} onComplete={onComplete} />);

    fireEvent.click(screen.getByText("Shut down the day"));
    await screen.findByText("Inbox has 1 untriaged item(s)");
    expect(shutdown).toHaveBeenLastCalledWith("2026-07-01", false);
    expect(onComplete).not.toHaveBeenCalled();

    fireEvent.click(screen.getByText("Shut down anyway"));
    await waitFor(() => expect(onComplete).toHaveBeenCalledWith(3));
    expect(shutdown).toHaveBeenLastCalledWith("2026-07-01", true);
  });

  it("completes in one press when there are no warnings", async () => {
    shutdown.mockResolvedValueOnce({ ok: true, warnings: [], streak: 5 });
    const onComplete = vi.fn();
    render(<ShutdownRitual date="2026-07-01" done={false} onComplete={onComplete} />);
    fireEvent.click(screen.getByText("Shut down the day"));
    await waitFor(() => expect(onComplete).toHaveBeenCalledWith(5));
  });
});
