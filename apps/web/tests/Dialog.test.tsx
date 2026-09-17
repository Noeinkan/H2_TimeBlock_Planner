import { describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";
import { Dialog } from "../src/components/ui/Dialog";

describe("Dialog", () => {
  it("is labelled by its title, focuses the first control and closes on Escape", () => {
    const onClose = vi.fn();
    render(
      <Dialog open onClose={onClose} title="Edit block">
        <input aria-label="Title" />
      </Dialog>
    );
    const dialog = screen.getByRole("dialog", { name: "Edit block" });
    expect(dialog).toHaveAttribute("aria-modal", "true");
    // The close button comes first in the panel.
    expect(document.activeElement).toBe(screen.getByRole("button", { name: "Close" }));
    fireEvent.keyDown(document, { key: "Escape" });
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it("keeps Tab inside the dialog", () => {
    render(
      <Dialog open onClose={vi.fn()} title="Pick">
        <button type="button">Last</button>
      </Dialog>
    );
    const last = screen.getByRole("button", { name: "Last" });
    last.focus();
    fireEvent.keyDown(document, { key: "Tab" });
    expect(document.activeElement).toBe(screen.getByRole("button", { name: "Close" }));
  });

  it("closes on a backdrop press but not on a press inside the panel", () => {
    const onClose = vi.fn();
    render(
      <Dialog open onClose={onClose} title="Pick" testId="backdrop">
        <p>Body</p>
      </Dialog>
    );
    fireEvent.mouseDown(screen.getByText("Body"));
    expect(onClose).not.toHaveBeenCalled();
    fireEvent.mouseDown(screen.getByTestId("backdrop"));
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it("renders nothing when closed", () => {
    render(
      <Dialog open={false} onClose={vi.fn()} title="Hidden">
        <p>Body</p>
      </Dialog>
    );
    expect(screen.queryByRole("dialog")).toBeNull();
  });
});
