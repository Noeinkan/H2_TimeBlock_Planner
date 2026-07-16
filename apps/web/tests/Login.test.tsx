import { describe, expect, it, vi } from "vitest";
import { render, screen, fireEvent, waitFor } from "@testing-library/react";
import { Login } from "../src/components/Login";
import { ApiError } from "../src/api/client";

vi.mock("../src/api/client", () => ({
  api: {
    login: vi.fn(),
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
    const { api } = await import("../src/api/client");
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
    const { api } = await import("../src/api/client");
    vi.mocked(api.login).mockRejectedValue(new ApiError(429, "Too many attempts"));
    render(<Login onSuccess={vi.fn()} />);
    fireEvent.change(screen.getByLabelText(/Username/i), { target: { value: "u" } });
    fireEvent.change(screen.getByLabelText(/Password/i), { target: { value: "p" } });
    fireEvent.click(screen.getByRole("button", { name: /sign in/i }));
    await waitFor(() => {
      expect(screen.getByRole("alert")).toHaveTextContent("Rate limited");
    });
  });
});
