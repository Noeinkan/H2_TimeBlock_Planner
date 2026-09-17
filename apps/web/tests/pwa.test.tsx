import { afterEach, describe, expect, it, vi } from "vitest";
import { act, render, screen } from "@testing-library/react";
import swSource from "../public/sw.js?raw";
import { registerServiceWorker } from "../src/pwa/registerServiceWorker";
import { clearOfflineData } from "../src/pwa/clearOfflineData";
import { OfflineBanner } from "../src/pwa/OfflineBanner";

// Undo list for properties overridden on jsdom's window/navigator/document.
const restores: Array<() => void> = [];

function override(target: object, key: string, get: () => unknown) {
  const original = Object.getOwnPropertyDescriptor(target, key);
  Object.defineProperty(target, key, { configurable: true, get });
  restores.push(() => {
    if (original) Object.defineProperty(target, key, original);
    else delete (target as Record<string, unknown>)[key];
  });
}

afterEach(() => {
  while (restores.length) restores.pop()!();
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe("registerServiceWorker", () => {
  it("does nothing outside production builds", () => {
    const register = vi.fn(() => Promise.resolve());
    override(navigator, "serviceWorker", () => ({ register }));
    override(window, "isSecureContext", () => true);

    registerServiceWorker();
    window.dispatchEvent(new Event("load"));

    expect(register).not.toHaveBeenCalled();
  });

  it("does not throw when the browser has no service worker support", () => {
    vi.stubEnv("PROD", true);
    override(window, "isSecureContext", () => true);
    expect("serviceWorker" in navigator).toBe(false);
    expect(() => registerServiceWorker()).not.toThrow();
  });

  it("does nothing outside a secure context", () => {
    vi.stubEnv("PROD", true);
    const register = vi.fn(() => Promise.resolve());
    override(navigator, "serviceWorker", () => ({ register }));
    override(window, "isSecureContext", () => false);

    registerServiceWorker();

    expect(register).not.toHaveBeenCalled();
  });

  it("registers /sw.js once the page has loaded, and only warns on failure", async () => {
    vi.stubEnv("PROD", true);
    const register = vi.fn(() => Promise.reject(new Error("blocked")));
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    override(navigator, "serviceWorker", () => ({ register }));
    override(window, "isSecureContext", () => true);
    override(document, "readyState", () => "loading");

    registerServiceWorker();
    expect(register).not.toHaveBeenCalled();

    window.dispatchEvent(new Event("load"));
    expect(register).toHaveBeenCalledWith("/sw.js", { scope: "/" });
    await vi.waitFor(() => expect(warn).toHaveBeenCalled());
  });
});

describe("OfflineBanner", () => {
  it("appears while offline and disappears on reconnect", () => {
    let online = true;
    override(navigator, "onLine", () => online);

    render(<OfflineBanner />);
    expect(screen.queryByRole("status")).not.toBeInTheDocument();

    act(() => {
      online = false;
      window.dispatchEvent(new Event("offline"));
    });
    expect(screen.getByRole("status")).toHaveTextContent("You're offline. Showing the last copy loaded on this device");

    act(() => {
      online = true;
      window.dispatchEvent(new Event("online"));
    });
    expect(screen.queryByRole("status")).not.toBeInTheDocument();
  });
});

describe("clearOfflineData", () => {
  it("resolves when the Cache API is unavailable", async () => {
    vi.stubGlobal("caches", undefined);
    await expect(clearOfflineData()).resolves.toBeUndefined();
  });

  it("deletes only the API caches and tells the worker", async () => {
    const remove = vi.fn(async () => true);
    vi.stubGlobal("caches", {
      keys: async () => ["timeblock-shell-v1", "timeblock-assets-v1", "timeblock-api-v1"],
      delete: remove,
    });
    const postMessage = vi.fn();
    override(navigator, "serviceWorker", () => ({ controller: { postMessage } }));

    await clearOfflineData();

    expect(remove).toHaveBeenCalledTimes(1);
    expect(remove).toHaveBeenCalledWith("timeblock-api-v1");
    expect(postMessage).toHaveBeenCalledWith({ type: "CLEAR_API_CACHE" });
  });

  it("never throws when storage fails", async () => {
    vi.stubGlobal("caches", { keys: () => Promise.reject(new Error("denied")), delete: vi.fn() });
    override(navigator, "serviceWorker", () => ({
      controller: null,
      getRegistration: () => Promise.reject(new Error("denied")),
    }));
    await expect(clearOfflineData()).resolves.toBeUndefined();
  });
});

// ---------------------------------------------------------------------------
// public/sw.js, evaluated against a fake worker scope and Cache Storage.

const ORIGIN = "https://planner.test";

type FakeRequest = { url: string; method: string; mode: string };
type Network = (input: string | FakeRequest, init?: RequestInit) => Promise<Response>;

const keyOf = (req: string | { url: string }) => new URL(typeof req === "string" ? req : req.url, ORIGIN).href;

class FakeCache {
  entries = new Map<string, Response>();
  constructor(private network: Network) {}
  async match(req: string | FakeRequest) {
    return this.entries.get(keyOf(req))?.clone();
  }
  async put(req: string | FakeRequest, res: Response) {
    this.entries.delete(keyOf(req));
    this.entries.set(keyOf(req), res);
  }
  async addAll(urls: string[]) {
    for (const url of urls) {
      const res = await this.network(url);
      if (!res.ok) throw new TypeError(`addAll: ${url} ${res.status}`);
      await this.put(url, res);
    }
  }
  async keys() {
    return [...this.entries.keys()].map((url) => ({ url }));
  }
  async delete(req: string | FakeRequest) {
    return this.entries.delete(keyOf(req));
  }
}

class FakeCacheStorage {
  stores = new Map<string, FakeCache>();
  constructor(private network: Network) {}
  async open(name: string) {
    if (!this.stores.has(name)) this.stores.set(name, new FakeCache(this.network));
    return this.stores.get(name)!;
  }
  async keys() {
    return [...this.stores.keys()];
  }
  async delete(name: string) {
    return this.stores.delete(name);
  }
  named(prefix: string) {
    const name = [...this.stores.keys()].find((n) => n.startsWith(prefix));
    return name ? this.stores.get(name) : undefined;
  }
}

const SHELL_HTML =
  '<!doctype html><script type="module" crossorigin src="/assets/index-abc.js"></script>' +
  '<link rel="stylesheet" crossorigin href="/assets/index-def.css">';

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });
const html = (body: string) => new Response(body, { headers: { "Content-Type": "text/html" } });

function loadWorker() {
  const listeners = new Map<string, (event: unknown) => void>();
  const scope = {
    location: { origin: ORIGIN },
    addEventListener: (type: string, fn: (event: unknown) => void) => listeners.set(type, fn),
    skipWaiting: vi.fn(async () => {}),
    clients: { claim: vi.fn(async () => {}) },
  };
  const network = vi.fn<Network>(async () => {
    throw new TypeError("Failed to fetch");
  });
  const caches = new FakeCacheStorage((input) => network(input));
  new Function("self", "caches", "fetch", "Response", swSource)(scope, caches, network, Response);

  /** Dispatches an extendable event and waits for everything it started. */
  async function lifecycle(type: string, extra: object = {}) {
    const waits: Promise<unknown>[] = [];
    listeners.get(type)!({ ...extra, waitUntil: (p: Promise<unknown>) => waits.push(p) });
    await Promise.all(waits);
  }

  async function request(path: string, init: Partial<FakeRequest> = {}) {
    const waits: Promise<unknown>[] = [];
    let answer: Promise<Response> | undefined;
    listeners.get("fetch")!({
      request: { method: "GET", mode: "cors", ...init, url: new URL(path, ORIGIN).href },
      respondWith: (p: Promise<Response>) => (answer = p),
      waitUntil: (p: Promise<unknown>) => waits.push(p),
    });
    const response = answer ? await answer : undefined;
    await Promise.all(waits);
    return response;
  }

  const online = () =>
    network.mockImplementation(async (input) => {
      const path = new URL(typeof input === "string" ? input : input.url, ORIGIN).pathname;
      if (path === "/") return html(SHELL_HTML);
      if (path.startsWith("/assets/")) return new Response("/* asset */", { headers: { "Content-Type": "text/javascript" } });
      if (path.startsWith("/api/")) return json({ path });
      return new Response("static");
    });
  const offline = () =>
    network.mockImplementation(async () => {
      throw new TypeError("Failed to fetch");
    });

  return { scope, caches, network, lifecycle, request, online, offline };
}

describe("service worker (public/sw.js)", () => {
  it("precaches the shell, its assets and the icons on install", async () => {
    const sw = loadWorker();
    sw.online();
    await sw.lifecycle("install");

    expect([...sw.caches.named("timeblock-assets-")!.entries.keys()]).toEqual([
      `${ORIGIN}/assets/index-abc.js`,
      `${ORIGIN}/assets/index-def.css`,
    ]);
    const shell = sw.caches.named("timeblock-shell-")!;
    expect(shell.entries.has(`${ORIGIN}/`)).toBe(true);
    expect(shell.entries.has(`${ORIGIN}/manifest.webmanifest`)).toBe(true);
    expect(shell.entries.has(`${ORIGIN}/icons/icon-maskable-512.png`)).toBe(true);
    expect(sw.network).toHaveBeenCalledWith("/", { cache: "reload" });
    expect(sw.scope.skipWaiting).toHaveBeenCalled();
  });

  it("drops caches from other versions on activate and takes control", async () => {
    const sw = loadWorker();
    await sw.caches.open("timeblock-api-v0");
    await sw.caches.open("unrelated-cache");
    await sw.caches.open("timeblock-shell-v1");
    await sw.lifecycle("activate");

    expect(await sw.caches.keys()).toEqual(["unrelated-cache", "timeblock-shell-v1"]);
    expect(sw.scope.clients.claim).toHaveBeenCalled();
  });

  it("leaves writes, cross-origin and other API requests to the network", async () => {
    const sw = loadWorker();
    sw.online();
    expect(await sw.request("/api/blocks", { method: "POST" })).toBeUndefined();
    expect(await sw.request("https://cdn.example.com/lib.js")).toBeUndefined();
    expect(await sw.request("/api/inbox/3/triage")).toBeUndefined();
    expect(sw.caches.stores.size).toBe(0);
  });

  it("serves the last good API response when the network fails", async () => {
    const sw = loadWorker();
    sw.online();
    const fresh = await sw.request("/api/day/2026-09-17");
    expect(await fresh!.json()).toEqual({ path: "/api/day/2026-09-17" });

    sw.offline();
    const cached = await sw.request("/api/day/2026-09-17");
    expect(await cached!.json()).toEqual({ path: "/api/day/2026-09-17" });

    const neverLoaded = await sw.request("/api/week?start=2026-09-14&days=7");
    expect(neverLoaded!.type).toBe("error");
  });

  it("never caches failures, and a 401 wipes the offline copy", async () => {
    const sw = loadWorker();
    sw.online();
    await sw.request("/api/auth/me");
    expect(sw.caches.named("timeblock-api-")!.entries.size).toBe(1);

    sw.network.mockImplementation(async () => json({ detail: "Not authenticated" }, 401));
    expect((await sw.request("/api/auth/me"))!.status).toBe(401);
    expect(sw.caches.named("timeblock-api-")).toBeUndefined();

    sw.network.mockImplementation(async () => json({ detail: "boom" }, 500));
    await sw.request("/api/stats?range=7d");
    expect(sw.caches.named("timeblock-api-")!.entries.size).toBe(0);
  });

  it("clears the API cache on sign-in/out requests and on CLEAR_API_CACHE", async () => {
    const sw = loadWorker();
    sw.online();
    await sw.request("/api/templates");
    expect(await sw.request("/api/auth/logout", { method: "POST" })).toBeUndefined();
    expect(sw.caches.named("timeblock-api-")).toBeUndefined();

    await sw.request("/api/templates");
    await sw.lifecycle("message", { data: { type: "CLEAR_API_CACHE" } });
    expect(sw.caches.named("timeblock-api-")).toBeUndefined();
  });

  it("falls back to the cached shell for navigations when offline", async () => {
    const sw = loadWorker();
    sw.online();
    await sw.lifecycle("install");

    sw.offline();
    const page = await sw.request("/?view=week", { mode: "navigate" });
    expect(await page!.text()).toBe(SHELL_HTML);
  });

  it("serves hashed assets cache-first and ignores SPA fallbacks", async () => {
    const sw = loadWorker();
    sw.online();
    await sw.request("/assets/index-abc.js");

    sw.offline();
    expect(await (await sw.request("/assets/index-abc.js"))!.text()).toBe("/* asset */");

    sw.network.mockImplementation(async () => html(SHELL_HTML));
    await sw.request("/assets/missing.js");
    expect(sw.caches.named("timeblock-assets-")!.entries.has(`${ORIGIN}/assets/missing.js`)).toBe(false);
  });
});
