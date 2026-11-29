import type {
  Block,
  DayBundle,
  DayTemplate,
  InboxItem,
  ShutdownResult,
  StatsResponse,
  TemplateApplyResult,
  TopPriority,
  WeekDay,
} from "../types";

export class ApiError extends Error {
  status: number;
  constructor(status: number, message: string) {
    super(message);
    this.status = status;
  }
}

/** Status used for requests that never reached the server (offline, DNS, CORS). */
export const NETWORK_ERROR_STATUS = 0;

// Listeners notified on 401 so the app can clear auth state and bounce to /login.
const unauthorizedListeners = new Set<() => void>();
export function onUnauthorized(cb: () => void): () => void {
  unauthorizedListeners.add(cb);
  return () => unauthorizedListeners.delete(cb);
}

async function request<T>(path: string, init?: RequestInit): Promise<T> {
  let res: Response;
  try {
    res = await fetch(path, {
      credentials: "include",
      ...init,
      // Spread last so a caller passing its own headers doesn't drop the JSON
      // content type.
      headers: { "Content-Type": "application/json", ...(init?.headers ?? {}) },
    });
  } catch (e) {
    if (e instanceof DOMException && e.name === "AbortError") throw e;
    // fetch only rejects when the request never got an HTTP answer. Without
    // this the caller sees a bare TypeError and most call sites stay silent.
    throw new ApiError(
      NETWORK_ERROR_STATUS,
      navigator.onLine
        ? "Can't reach the server. Check your connection and try again."
        : "You're offline. Changes can't be saved until you reconnect."
    );
  }
  if (res.status === 204) return undefined as T;
  if (!res.ok) {
    let detail = res.statusText;
    try {
      const body = await res.json();
      detail = typeof body.detail === "string" ? body.detail : detail;
    } catch {
      /* ignore */
    }
    if (res.status === 401) {
      // Don't bounce on the login endpoint itself (avoids loops and lets the
      // form show "Invalid credentials"). Anything else that's 401 means the
      // session is gone or invalid — kick back to the login screen.
      if (!path.endsWith("/api/auth/login")) {
        unauthorizedListeners.forEach((cb) => cb());
      }
    }
    throw new ApiError(res.status, detail);
  }
  return res.json() as Promise<T>;
}

/** Message to show for any error thrown by the api client. */
export function errorMessage(e: unknown, fallback = "Something went wrong"): string {
  if (e instanceof ApiError && e.message) return e.message;
  return fallback;
}

export const api = {
  login: (username: string, password: string) =>
    request<void>("/api/auth/login", {
      method: "POST",
      body: JSON.stringify({ username, password }),
    }),
  passwordRecoveryStatus: () => request<{ enabled: boolean }>("/api/auth/password-recovery"),
  requestPasswordRecovery: (username: string) =>
    request<void>("/api/auth/password-recovery", {
      method: "POST",
      body: JSON.stringify({ username }),
    }),
  finishPasswordRecovery: (token: string, new_password: string) =>
    request<void>("/api/auth/password-recovery/complete", {
      method: "POST",
      body: JSON.stringify({ token, new_password }),
    }),
  logout: () => request<void>("/api/auth/logout", { method: "POST" }),
  me: () => request<{ username: string }>("/api/auth/me"),
  changePassword: (current_password: string, new_password: string) =>
    request<void>("/api/auth/password", {
      method: "POST",
      body: JSON.stringify({ current_password, new_password }),
    }),
  getDay: (date: string) => request<DayBundle>(`/api/day/${date}`),
  /** `keepalive` lets the request finish while the page is being closed. */
  updateDay: (date: string, body: { notes?: string; grateful?: string }, options: { keepalive?: boolean } = {}) =>
    request<DayBundle>(`/api/day/${date}`, {
      method: "PUT",
      body: JSON.stringify(body),
      keepalive: options.keepalive,
    }),
  createBlock: (body: Record<string, unknown>) =>
    request<Block>("/api/blocks", {
      method: "POST",
      body: JSON.stringify(body),
    }),
  updateBlock: (id: number, body: Record<string, unknown>) =>
    request<Block>(`/api/blocks/${id}`, {
      method: "PATCH",
      body: JSON.stringify(body),
    }),
  deleteBlock: (id: number) => request<void>(`/api/blocks/${id}`, { method: "DELETE" }),
  redraw: (date: string, from_utc: string) =>
    request<DayBundle>("/api/blocks/redraw", {
      method: "POST",
      body: JSON.stringify({ date, from_utc }),
    }),
  createPriority: (date: string, text: string, position?: number) =>
    request<TopPriority>(`/api/day/${date}/priorities`, {
      method: "POST",
      body: JSON.stringify({ text, position }),
    }),
  updatePriority: (date: string, id: number, body: Record<string, unknown>) =>
    request<TopPriority>(`/api/day/${date}/priorities/${id}`, {
      method: "PATCH",
      body: JSON.stringify(body),
    }),
  deletePriority: (date: string, id: number) =>
    request<void>(`/api/day/${date}/priorities/${id}`, { method: "DELETE" }),
  createInbox: (date: string, text: string) =>
    request<InboxItem>(`/api/day/${date}/inbox`, {
      method: "POST",
      body: JSON.stringify({ text }),
    }),
  triageInbox: (id: number) =>
    request<InboxItem>(`/api/inbox/${id}/triage`, { method: "POST" }),
  promoteInbox: (id: number, body: Record<string, unknown>) =>
    request<Block>(`/api/inbox/${id}/promote`, {
      method: "POST",
      body: JSON.stringify(body),
    }),
  /**
   * `confirmed: false` asks the server for warnings first and records the
   * shutdown only when there are none; `true` records it regardless.
   */
  shutdown: (date: string, confirmed: boolean) =>
    request<ShutdownResult>(`/api/day/${date}/shutdown`, {
      method: "POST",
      body: JSON.stringify({ confirmed }),
    }),
  stats: (range = "7d") => request<StatsResponse>(`/api/stats?range=${range}`),
  week: (start: string, days = 7) =>
    request<{ days: WeekDay[] }>(`/api/week?start=${start}&days=${days}`),
  listTemplates: () => request<DayTemplate[]>("/api/templates"),
  createTemplate: (name: string, from_date: string) =>
    request<DayTemplate>("/api/templates", {
      method: "POST",
      body: JSON.stringify({ name, from_date }),
    }),
  deleteTemplate: (id: number) => request<void>(`/api/templates/${id}`, { method: "DELETE" }),
  applyTemplate: (id: number, date: string) =>
    request<TemplateApplyResult>(`/api/templates/${id}/apply`, {
      method: "POST",
      body: JSON.stringify({ date }),
    }),
  linearIssues: () =>
    request<import("../types").LinearIssuesResponse>("/api/linear/issues"),
  linearCreateSubissue: (body: { title: string; parent_id: string; team_id: string }) =>
    request<import("../types").LinearIssue>("/api/linear/issues", {
      method: "POST",
      body: JSON.stringify(body),
    }),
  linearMoveParent: (issueId: string, parentId: string) =>
    request<import("../types").LinearIssue>(`/api/linear/issues/${issueId}/parent`, {
      method: "POST",
      body: JSON.stringify({ parent_id: parentId }),
    }),
  linearClose: (issueId: string) =>
    request<import("../types").LinearIssue>(`/api/linear/issues/${issueId}/close`, {
      method: "POST",
    }),
  syncStatus: () => request<import("../types").SyncStatus>("/api/sync/status"),
  syncPull: () =>
    request<import("../types").SyncStatus>("/api/sync/pull", { method: "POST" }),
  syncPush: () =>
    request<import("../types").SyncStatus>("/api/sync/push", { method: "POST" }),
};
