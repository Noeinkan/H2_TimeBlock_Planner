import { afterEach, describe, expect, it, vi } from "vitest";
import { api, ApiError, errorMessage, NETWORK_ERROR_STATUS, onUnauthorized } from "../src/api/client";

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("api client", () => {
  it("turns a failed fetch into an ApiError with a readable message", async () => {
    vi.stubGlobal("fetch", vi.fn().mockRejectedValue(new TypeError("Failed to fetch")));
    const err = await api.getDay("2026-07-01").catch((e) => e);
    expect(err).toBeInstanceOf(ApiError);
    expect(err.status).toBe(NETWORK_ERROR_STATUS);
    expect(errorMessage(err)).toMatch(/server|offline/i);
  });

  it("uses the server's detail message and notifies 401 listeners", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue(
        new Response(JSON.stringify({ detail: "Not authenticated" }), { status: 401 })
      )
    );
    const listener = vi.fn();
    const off = onUnauthorized(listener);
    const err = await api.getDay("2026-07-01").catch((e) => e);
    off();
    expect(err.status).toBe(401);
    expect(err.message).toBe("Not authenticated");
    expect(listener).toHaveBeenCalledTimes(1);
  });

  it("sends the shutdown confirmation flag", async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValue(new Response(JSON.stringify({ ok: false, warnings: [], streak: 0 })));
    vi.stubGlobal("fetch", fetchMock);
    await api.shutdown("2026-07-01", false);
    const [, init] = fetchMock.mock.calls[0];
    expect(JSON.parse(init.body)).toEqual({ confirmed: false });
    expect(init.headers["Content-Type"]).toBe("application/json");
  });
});
