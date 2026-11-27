export class ApiError extends Error {
  status: number;
  constructor(status: number, message: string) {
    super(message);
    this.status = status;
  }
}

// Listeners notified on 401 so the app can clear auth state and bounce to /login.
const unauthorizedListeners = new Set<() => void>();
export function onUnauthorized(cb: () => void): () => void {
  unauthorizedListeners.add(cb);
  return () => unauthorizedListeners.delete(cb);
}

async function request<T>(path: string, init?: RequestInit): Promise<T> {
  const res = await fetch(path, {
    credentials: "include",
    headers: { "Content-Type": "application/json", ...(init?.headers ?? {}) },
    ...init,
  });
  if (res.status === 204) return undefined as T;
  if (!res.ok) {
    let detail = res.statusText;
    try {
      const body = await res.json();
      detail = body.detail ?? detail;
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

export const api = {
  login: (username: string, password: string) =>
    request<void>("/api/auth/login", {
      method: "POST",
      body: JSON.stringify({ username, password }),
    }),
  logout: () => request<void>("/api/auth/logout", { method: "POST" }),
  me: () => request<{ username: string }>("/api/auth/me"),
  changePassword: (current_password: string, new_password: string) =>
    request<void>("/api/auth/password", {
      method: "POST",
      body: JSON.stringify({ current_password, new_password }),
    }),
  getDay: (date: string) => request<import("../types").DayBundle>(`/api/day/${date}`),
  updateDay: (date: string, body: { notes?: string; grateful?: string }) =>
    request<import("../types").DayBundle>(`/api/day/${date}`, {
      method: "PUT",
      body: JSON.stringify(body),
    }),
  createBlock: (body: Record<string, unknown>) =>
    request<import("../types").Block>("/api/blocks", {
      method: "POST",
      body: JSON.stringify(body),
    }),
  updateBlock: (id: number, body: Record<string, unknown>) =>
    request<import("../types").Block>(`/api/blocks/${id}`, {
      method: "PATCH",
      body: JSON.stringify(body),
    }),
  deleteBlock: (id: number) => request<void>(`/api/blocks/${id}`, { method: "DELETE" }),
  redraw: (date: string, from_utc: string) =>
    request<import("../types").DayBundle>("/api/blocks/redraw", {
      method: "POST",
      body: JSON.stringify({ date, from_utc }),
    }),
  createPriority: (date: string, text: string, position?: number) =>
    request<import("../types").TopPriority>(`/api/day/${date}/priorities`, {
      method: "POST",
      body: JSON.stringify({ text, position }),
    }),
  updatePriority: (date: string, id: number, body: Record<string, unknown>) =>
    request<import("../types").TopPriority>(`/api/day/${date}/priorities/${id}`, {
      method: "PATCH",
      body: JSON.stringify(body),
    }),
  deletePriority: (date: string, id: number) =>
    request<void>(`/api/day/${date}/priorities/${id}`, { method: "DELETE" }),
  createInbox: (date: string, text: string) =>
    request<import("../types").InboxItem>(`/api/day/${date}/inbox`, {
      method: "POST",
      body: JSON.stringify({ text }),
    }),
  triageInbox: (id: number) =>
    request<import("../types").InboxItem>(`/api/inbox/${id}/triage`, { method: "POST" }),
  promoteInbox: (id: number, body: Record<string, unknown>) =>
    request<import("../types").Block>(`/api/inbox/${id}/promote`, {
      method: "POST",
      body: JSON.stringify(body),
    }),
  shutdown: (date: string, confirmed = true) =>
    request<{ ok: boolean; warnings: string[]; streak: number }>(`/api/day/${date}/shutdown`, {
      method: "POST",
      body: JSON.stringify({ confirmed }),
    }),
  stats: (range = "7d") =>
    request<import("../types").StatsResponse>(`/api/stats?range=${range}`),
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
