import { useEffect, useRef, useState } from "react";
import { CalendarPlus, ExternalLink, GripVertical } from "lucide-react";
import { api } from "../../api/client";
import type { LinearIssue, LinearIssuesResponse } from "../../types";

const LONG_PRESS_MS = 380;
const SCROLL_CANCEL_PX = 10;
const DRAG_PX = 4;

interface LinearIssuesProps {
  onToast?: (msg: string, type?: "error" | "info") => void;
  onSchedule?: (issue: LinearIssue) => Promise<void>;
}

export function LinearIssues({ onToast, onSchedule }: LinearIssuesProps) {
  const [data, setData] = useState<LinearIssuesResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [collapsed, setCollapsed] = useState<Record<string, boolean>>({});
  const [draftParent, setDraftParent] = useState<string | null>(null);
  const [draftTitle, setDraftTitle] = useState("");
  const [moveId, setMoveId] = useState<string | null>(null);
  const [moveParent, setMoveParent] = useState("");
  const [confirmClose, setConfirmClose] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [scheduling, setScheduling] = useState<string | null>(null);
  const [ghost, setGhost] = useState<{ x: number; y: number; issue: LinearIssue } | null>(null);

  const reload = async () => {
    setLoading(true);
    try {
      const next = await api.linearIssues();
      setData(next);
    } catch (err) {
      setData({
        configured: true,
        issues: [],
        detail: err instanceof Error ? err.message : "Could not load Linear issues",
      });
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void reload();
  }, []);

  const flat = flatten(data?.issues ?? []);
  const schedule = async (issue: LinearIssue) => {
    setScheduling(issue.id);
    try {
      await onSchedule?.(issue);
    } catch (err) {
      onToast?.(err instanceof Error ? err.message : "Could not schedule the issue", "error");
    } finally {
      setScheduling(null);
    }
  };

  const run = async (action: () => Promise<unknown>, ok: string) => {
    setBusy(true);
    try {
      await action();
      onToast?.(ok, "info");
      await reload();
    } catch (err) {
      onToast?.(err instanceof Error ? err.message : "Linear request failed", "error");
    } finally {
      setBusy(false);
      setDraftParent(null);
      setDraftTitle("");
      setMoveId(null);
      setConfirmClose(null);
    }
  };

  return (
    <section className="flex min-h-0 flex-1 flex-col py-3" data-testid="linear-issues">
      {loading && <p className="text-sm text-stone-500">Loading Linear…</p>}
      {!loading && data && !data.configured && (
        <p className="text-sm text-stone-600" data-testid="linear-unconfigured">
          {data.detail || "LINEAR_API_KEY is not set. The planner still works without Linear."}
        </p>
      )}
      {!loading && data?.configured && data.detail && (
        <p className="text-sm text-red-700" role="alert" data-testid="linear-error">
          {data.detail} The planner still works.
        </p>
      )}
      {!loading && data?.configured && !data.detail && data.issues.length === 0 && (
        <p className="text-sm text-stone-500">No open issues assigned to you.</p>
      )}
      {!loading && data?.configured && data.issues.length > 0 && (
        <p className="mb-2 text-xs text-zinc-600">
          Drag an issue onto the calendar{onSchedule && " or use Schedule to book the next open slot on the selected day"}.
        </p>
      )}
      {!loading && data?.configured && data.issues.length > 0 && (
        <ul className="scroll-thin min-h-0 space-y-2 overflow-y-auto overscroll-contain touch-pan-y">
          {data.issues.map((issue) => (
            <IssueNode
              key={issue.id}
              issue={issue}
              depth={0}
              collapsed={collapsed}
              onToggle={(id) => setCollapsed((prev) => ({ ...prev, [id]: !prev[id] }))}
              onDragGhost={setGhost}
              onSchedule={onSchedule ? schedule : undefined}
              scheduling={scheduling}
              busy={busy}
              draftParent={draftParent}
              draftTitle={draftTitle}
              onDraftTitle={setDraftTitle}
              onStartDraft={(id) => {
                setDraftParent(id);
                setDraftTitle("");
                setMoveId(null);
                setConfirmClose(null);
              }}
              onCancelDraft={() => setDraftParent(null)}
              onCreateSub={(parent) =>
                void run(
                  () =>
                    api.linearCreateSubissue({
                      title: draftTitle.trim(),
                      parent_id: parent.id,
                      team_id: parent.team_id,
                    }),
                  "Sub-issue created"
                )
              }
              moveId={moveId}
              moveParent={moveParent}
              onStartMove={(id) => {
                setMoveId(id);
                setMoveParent("");
                setDraftParent(null);
                setConfirmClose(null);
              }}
              onMoveParent={setMoveParent}
              onConfirmMove={(issueId) =>
                void run(() => api.linearMoveParent(issueId, moveParent), "Issue moved")
              }
              confirmClose={confirmClose}
              onAskClose={setConfirmClose}
              onClose={(id) => void run(() => api.linearClose(id), "Issue closed in Linear")}
              parents={flat}
            />
          ))}
        </ul>
      )}
      {ghost && (
        <div
          className="pointer-events-none fixed z-[70] flex max-w-64 items-center gap-2 rounded-lg bg-zinc-900 px-3 py-2 text-xs text-white shadow-lg"
          style={{ left: ghost.x + 12, top: ghost.y + 12 }}
          data-testid="linear-drag-ghost"
        >
          <span className="shrink-0 font-semibold">{ghost.issue.identifier}</span>
          <span className="truncate">{ghost.issue.title}</span>
        </div>
      )}
    </section>
  );
}

function flatten(issues: LinearIssue[]): LinearIssue[] {
  const out: LinearIssue[] = [];
  const walk = (nodes: LinearIssue[]) => {
    for (const node of nodes) {
      out.push(node);
      if (node.children?.length) walk(node.children);
    }
  };
  walk(issues);
  return out;
}

function IssueNode({
  issue,
  depth,
  collapsed,
  onToggle,
  onDragGhost,
  onSchedule,
  scheduling,
  busy,
  draftParent,
  draftTitle,
  onDraftTitle,
  onStartDraft,
  onCancelDraft,
  onCreateSub,
  moveId,
  moveParent,
  onStartMove,
  onMoveParent,
  onConfirmMove,
  confirmClose,
  onAskClose,
  onClose,
  parents,
}: {
  issue: LinearIssue;
  depth: number;
  collapsed: Record<string, boolean>;
  onToggle: (id: string) => void;
  onDragGhost: (ghost: { x: number; y: number; issue: LinearIssue } | null) => void;
  onSchedule?: (issue: LinearIssue) => Promise<void>;
  scheduling: string | null;
  busy: boolean;
  draftParent: string | null;
  draftTitle: string;
  onDraftTitle: (value: string) => void;
  onStartDraft: (id: string) => void;
  onCancelDraft: () => void;
  onCreateSub: (issue: LinearIssue) => void;
  moveId: string | null;
  moveParent: string;
  onStartMove: (id: string) => void;
  onMoveParent: (id: string) => void;
  onConfirmMove: (id: string) => void;
  confirmClose: string | null;
  onAskClose: (id: string | null) => void;
  onClose: (id: string) => void;
  parents: LinearIssue[];
}) {
  const hasChildren = issue.children.length > 0;
  const isCollapsed = collapsed[issue.id] === true;
  const drag = useRowDrag(issue, onDragGhost);

  return (
    <li style={{ marginLeft: depth ? 12 : 0 }}>
      <div
        className="cursor-grab rounded-lg border border-zinc-200 bg-white px-2 py-1.5 text-sm touch-pan-y hover:border-indigo-200 active:cursor-grabbing"
        data-testid={`linear-issue-${issue.identifier}`}
        onPointerDown={drag.onPointerDown}
        onPointerMove={drag.onPointerMove}
        onPointerUp={drag.onPointerUp}
        onPointerCancel={drag.onPointerCancel}
        onContextMenu={(event) => event.preventDefault()}
      >
        <div className="flex items-start gap-1.5">
          <GripVertical className="mt-2 h-4 w-4 shrink-0 text-zinc-400" aria-hidden="true" />
          {hasChildren ? (
            <button
              type="button"
              className="min-w-8 min-h-8 text-stone-500"
              aria-expanded={!isCollapsed}
              aria-label={isCollapsed ? "Expand sub-issues" : "Collapse sub-issues"}
              onPointerDown={(event) => event.stopPropagation()}
              onClick={() => onToggle(issue.id)}
            >
              {isCollapsed ? "▸" : "▾"}
            </button>
          ) : (
            <span className="w-8" />
          )}
          <div className="min-w-0 flex-1">
            <div className="flex items-center gap-2">
              <a
                href={issue.url || `https://linear.app/issue/${issue.identifier}`}
                target="_blank"
                rel="noreferrer"
                className="inline-flex shrink-0 items-center gap-1 font-medium text-indigo-700 hover:underline"
                title="Open in Linear"
                onPointerDown={(event) => event.stopPropagation()}
              >
                {issue.identifier}
                <ExternalLink className="h-3 w-3" aria-hidden="true" />
              </a>
              <span className="text-[10px] uppercase tracking-wide text-stone-500">
                {issue.state.name}
              </span>
            </div>
            <div className="break-words font-medium text-zinc-900">{issue.title}</div>
          </div>
        </div>
        <div className="mt-2 flex flex-wrap items-center gap-1" onPointerDown={(event) => event.stopPropagation()}>
          {onSchedule && (
            <button
              type="button"
              className="inline-flex min-h-8 shrink-0 cursor-pointer items-center gap-1.5 rounded-md bg-indigo-50 px-2 text-xs font-semibold text-indigo-800 hover:bg-indigo-100 disabled:opacity-50"
              aria-label={`Schedule ${issue.identifier}`}
              aria-busy={scheduling === issue.id}
              disabled={scheduling !== null}
              onPointerDown={(event) => event.stopPropagation()}
              onClick={() => void onSchedule(issue)}
            >
              <CalendarPlus className="h-4 w-4" aria-hidden="true" />
              {scheduling === issue.id ? "Scheduling…" : "Schedule"}
            </button>
          )}
          {issue.team_id && (
            <button
              type="button"
              className="min-h-8 px-2 text-xs border rounded"
              disabled={busy}
              onClick={() => onStartDraft(issue.id)}
            >
              Sub-issue
            </button>
          )}
          <button
            type="button"
            className="min-h-8 px-2 text-xs border rounded"
            disabled={busy}
            onClick={() => onStartMove(issue.id)}
          >
            Move
          </button>
          {confirmClose === issue.id ? (
            <button
              type="button"
              className="min-h-8 px-2 text-xs border border-red-300 text-red-700 rounded"
              disabled={busy}
              onClick={() => onClose(issue.id)}
            >
              Confirm close
            </button>
          ) : (
            <button
              type="button"
              className="min-h-8 px-2 text-xs border rounded"
              disabled={busy}
              onClick={() => onAskClose(issue.id)}
            >
              Close
            </button>
          )}
        </div>
        {draftParent === issue.id && (
          <form
            className="flex gap-1 mt-1"
            onSubmit={(event) => {
              event.preventDefault();
              if (draftTitle.trim()) onCreateSub(issue);
            }}
            onPointerDown={(event) => event.stopPropagation()}
          >
            <input
              className="flex-1 min-w-0 border rounded px-2 py-1 text-xs"
              value={draftTitle}
              onChange={(event) => onDraftTitle(event.target.value)}
              placeholder="Sub-issue title"
              aria-label="Sub-issue title"
            />
            <button type="submit" className="min-h-8 px-2 text-xs border rounded" disabled={busy}>
              Add
            </button>
            <button type="button" className="min-h-8 px-2 text-xs" onClick={onCancelDraft}>
              Cancel
            </button>
          </form>
        )}
        {moveId === issue.id && (
          <div className="flex gap-1 mt-1" onPointerDown={(event) => event.stopPropagation()}>
            <select
              className="flex-1 min-w-0 border rounded px-1 py-1 text-xs"
              aria-label="New parent"
              value={moveParent}
              onChange={(event) => onMoveParent(event.target.value)}
            >
              <option value="">Choose parent</option>
              {parents
                .filter((parent) => parent.id !== issue.id)
                .map((parent) => (
                  <option key={parent.id} value={parent.id}>
                    {parent.identifier} {parent.title}
                  </option>
                ))}
            </select>
            <button
              type="button"
              className="min-h-8 px-2 text-xs border rounded"
              disabled={busy || !moveParent}
              onClick={() => onConfirmMove(issue.id)}
            >
              Save
            </button>
          </div>
        )}
      </div>
      {hasChildren && !isCollapsed && (
        <ul className="mt-1 space-y-1">
          {issue.children.map((child) => (
            <IssueNode
              key={child.id}
              issue={child}
              depth={depth + 1}
              collapsed={collapsed}
              onToggle={onToggle}
              onDragGhost={onDragGhost}
              onSchedule={onSchedule}
              scheduling={scheduling}
              busy={busy}
              draftParent={draftParent}
              draftTitle={draftTitle}
              onDraftTitle={onDraftTitle}
              onStartDraft={onStartDraft}
              onCancelDraft={onCancelDraft}
              onCreateSub={onCreateSub}
              moveId={moveId}
              moveParent={moveParent}
              onStartMove={onStartMove}
              onMoveParent={onMoveParent}
              onConfirmMove={onConfirmMove}
              confirmClose={confirmClose}
              onAskClose={onAskClose}
              onClose={onClose}
              parents={parents}
            />
          ))}
        </ul>
      )}
    </li>
  );
}

function useRowDrag(
  issue: LinearIssue,
  onGhost: (ghost: { x: number; y: number; issue: LinearIssue } | null) => void
) {
  const dragRef = useRef<{
    pointerId: number;
    originX: number;
    originY: number;
    timer: number | null;
    active: boolean;
    moved: boolean;
    target: HTMLElement | null;
  } | null>(null);

  const clearHover = () => {
    document
      .querySelector("[data-testid=schedule-grid]")
      ?.classList.remove("ring-2", "ring-stone-800");
  };

  const clear = () => {
    const current = dragRef.current;
    if (current?.timer != null) window.clearTimeout(current.timer);
    dragRef.current = null;
    onGhost(null);
    clearHover();
  };

  const capture = (target: HTMLElement | null, pointerId: number) => {
    if (target && typeof target.setPointerCapture === "function") {
      try {
        target.setPointerCapture(pointerId);
      } catch {
        /* pointer already released */
      }
    }
  };

  return {
    onPointerDown(event: React.PointerEvent) {
      if (event.button != null && event.button !== 0) return;
      clear();
      const target = event.currentTarget as HTMLElement;
      const originX = event.clientX;
      const originY = event.clientY;
      const activate = () => {
        const current = dragRef.current;
        if (!current || current.pointerId !== event.pointerId) return;
        current.active = true;
        current.timer = null;
        onGhost({ x: originX, y: originY, issue });
        capture(current.target, event.pointerId);
      };
      if (event.pointerType === "touch") {
        const timer = window.setTimeout(activate, LONG_PRESS_MS);
        dragRef.current = {
          pointerId: event.pointerId,
          originX,
          originY,
          timer,
          active: false,
          moved: false,
          target,
        };
        return;
      }
      event.preventDefault();
      dragRef.current = {
        pointerId: event.pointerId,
        originX,
        originY,
        timer: null,
        active: true,
        moved: false,
        target,
      };
      onGhost({ x: originX, y: originY, issue });
      capture(target, event.pointerId);
    },
    onPointerMove(event: React.PointerEvent) {
      const current = dragRef.current;
      if (!current || current.pointerId !== event.pointerId) return;
      const dist = Math.hypot(event.clientX - current.originX, event.clientY - current.originY);
      if (!current.active) {
        if (dist > SCROLL_CANCEL_PX) clear();
        return;
      }
      if (dist >= DRAG_PX) current.moved = true;
      onGhost({ x: event.clientX, y: event.clientY, issue });
      const grid = document.querySelector("[data-testid=schedule-grid]");
      if (grid instanceof HTMLElement) {
        const rect = grid.getBoundingClientRect();
        const over =
          event.clientX >= rect.left &&
          event.clientX <= rect.right &&
          event.clientY >= rect.top &&
          event.clientY <= rect.bottom;
        grid.classList.toggle("ring-2", over);
        grid.classList.toggle("ring-stone-800", over);
      }
    },
    onPointerUp(event: React.PointerEvent) {
      const current = dragRef.current;
      if (!current || current.pointerId !== event.pointerId) return;
      const shouldDrop = current.active && current.moved;
      const clientX = event.clientX;
      const clientY = event.clientY;
      clear();
      if (shouldDrop) {
        window.dispatchEvent(
          new CustomEvent("tb-linear-drop", {
            detail: { issue, clientX, clientY },
          })
        );
      }
    },
    onPointerCancel() {
      clear();
    },
  };
}
