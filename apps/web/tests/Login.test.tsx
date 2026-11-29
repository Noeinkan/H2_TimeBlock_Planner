import { describe, expect, it, vi } from "vitest";
import { render, screen, fireEvent, waitFor } from "@testing-library/react";
import { Login } from "../src/components/Login";
import { PasswordRecovery } from "../src/components/PasswordRecovery";
import { api, ApiError } from "../src/api/client";

vi.mock("../src/api/client", () => ({
  api: {
    login: vi.fn(),
    passwordRecoveryStatus: vi.fn().mockResolvedValue({ enabled: false }),
    requestPasswordRecovery: vi.fn().mockResolvedValue(undefined),
    finishPasswordRecovery: vi.fn().mockResolvedValue(undefined),
  },
  ApiError: class ApiError extends Error {
    status: number;
    constructor(status: number, message: string) {
      super(message);
      this.status = status;
    }
  },
}));

describe("Login", () => {
  it("shows error on invalid creds", async () => {
    vi.mocked(api.login).mockRejectedValue(new ApiError(401, "Invalid credentials"));
    render(<Login onSuccess={vi.fn()} />);
    fireEvent.change(screen.getByLabelText(/Username/i), { target: { value: "u" } });
    fireEvent.change(screen.getByLabelText(/Password/i), { target: { value: "p" } });
    fireEvent.click(screen.getByRole("button", { name: /sign in/i }));
    await waitFor(() => {
      expect(screen.getByRole("alert")).toHaveTextContent("Invalid credentials");
    });
  });

  it("shows rate limit message", async () => {
    vi.mocked(api.login).mockRejectedValue(new ApiError(429, "Too many attempts"));
    render(<Login onSuccess={vi.fn()} />);
    fireEvent.change(screen.getByLabelText(/Username/i), { target: { value: "u" } });
    fireEvent.change(screen.getByLabelText(/Password/i), { target: { value: "p" } });
    fireEvent.click(screen.getByRole("button", { name: /sign in/i }));
    await waitFor(() => {
      expect(screen.getByRole("alert")).toHaveTextContent("Rate limited");
    });
  });

  it("requests a reset by username when recovery is enabled", async () => {
    vi.mocked(api.passwordRecoveryStatus).mockResolvedValueOnce({ enabled: true });
    render(<Login onSuccess={vi.fn()} />);
    fireEvent.click(await screen.findByRole("button", { name: "Forgot password?" }));
    fireEvent.change(screen.getByLabelText("Username"), { target: { value: "admin" } });
    fireEvent.click(screen.getByRole("button", { name: "Send reset link" }));
    expect(await screen.findByRole("status")).toHaveTextContent(/if the account is eligible/i);
    expect(api.requestPasswordRecovery).toHaveBeenCalledWith("admin");
  });

  it("checks confirmation before submitting a new password", async () => {
    const onBack = vi.fn();
    render(<PasswordRecovery token="test-link" onBack={onBack} />);
    const password = "test-pass12!";
    expect(screen.getByLabelText("New password", { exact: true })).toHaveAttribute("minlength", "12");
    fireEvent.change(screen.getByLabelText("New password", { exact: true }), {
      target: { value: password },
    });
    fireEvent.change(screen.getByLabelText("Confirm new password"), {
      target: { value: "different-password" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Save new password" }));
    expect(screen.getByRole("alert")).toHaveTextContent("The passwords don't match.");
    expect(api.finishPasswordRecovery).not.toHaveBeenCalled();

    fireEvent.change(screen.getByLabelText("Confirm new password"), {
      target: { value: password },
    });
    fireEvent.click(screen.getByRole("button", { name: "Save new password" }));
    await waitFor(() => expect(onBack).toHaveBeenCalledWith(true));
    expect(api.finishPasswordRecovery).toHaveBeenCalledWith("test-link", password);
  });
});
