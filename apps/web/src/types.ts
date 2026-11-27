export type BlockCategory = "deep" | "shallow" | "break" | "meeting" | "buffer";
export type BlockStatus = "planned" | "in_progress" | "done" | "partial" | "skipped";

export const BLOCK_CATEGORIES: readonly BlockCategory[] = [
  "deep",
  "shallow",
  "meeting",
  "break",
  "buffer",
];

export const CATEGORY_LABELS: Record<BlockCategory, string> = {
  deep: "Deep work",
  shallow: "Shallow work",
  meeting: "Meeting",
  break: "Break",
  buffer: "Buffer",
};

export const STATUS_LABELS: Record<BlockStatus, string> = {
  planned: "Planned",
  in_progress: "In progress",
  done: "Done",
  partial: "Partial",
  skipped: "Skipped",
};

/** Mirror of ALLOWED_STATUS_TRANSITIONS in apps/api/app/models.py. */
export const ALLOWED_STATUS_TRANSITIONS: Record<BlockStatus, readonly BlockStatus[]> = {
  planned: ["in_progress", "done", "partial", "skipped"],
  in_progress: ["done", "partial", "skipped"],
  done: [],
  partial: [],
  skipped: [],
};

export interface Block {
  id: number;
  day_id: number;
  start_utc: string;
  end_utc: string;
  title: string;
  category: BlockCategory;
  notes: string;
  status: BlockStatus;
  linear_issue_id?: string;
  linear_identifier?: string;
}

export interface TopPriority {
  id: number;
  position: number;
  text: string;
  done: boolean;
  completed_at: string | null;
}

export interface InboxItem {
  id: number;
  text: string;
  created_at: string;
  triaged_at: string | null;
  promoted_block_id: number | null;
  external_provider?: string;
  external_id?: string;
  external_url?: string;
}

export interface SyncProvider {
  id: string;
  label: string;
  configured: boolean;
  connected: boolean;
  mode: "two-way" | "pull";
}

export interface SyncStatus {
  last_synced_at: string | null;
  pull_pending: number;
  push_pending: number;
  providers: SyncProvider[];
  summary?: string[];
}

export interface DayBundle {
  date: string;
  blocks: Block[];
  top_priorities: TopPriority[];
  inbox: InboxItem[];
  notes: string;
  grateful: string;
  shutdown: { done: boolean; at: string | null };
}

export interface TemplateBlock {
  /** Minutes from London midnight. */
  start_minute: number;
  end_minute: number;
  title: string;
  category: BlockCategory;
  notes: string;
}

export interface DayTemplate {
  id: number;
  name: string;
  created_at: string;
  blocks: TemplateBlock[];
}

export interface TemplateApplyResult {
  bundle: DayBundle;
  created: number;
  skipped: number;
}

export interface WeekDay {
  date: string;
  blocks: Block[];
  shutdown_done: boolean;
  deep_planned_hours: number;
  deep_done_hours: number;
}

export interface ShutdownResult {
  ok: boolean;
  warnings: string[];
  streak: number;
}

export interface StatsResponse {
  range: string;
  deep_hours_planned: number;
  deep_hours_done: number;
  shutdown_days: number;
  streak: number;
  by_day: { date: string; planned: number; done: number; shutdown: boolean }[];
}

export const CATEGORY_COLORS: Record<BlockCategory, string> = {
  deep: "bg-deep",
  shallow: "bg-shallow",
  break: "bg-break",
  meeting: "bg-meeting",
  buffer: "bg-buffer",
};

export interface LinearIssue {
  id: string;
  identifier: string;
  title: string;
  url: string;
  state: { id: string; name: string; type: string };
  team_id: string;
  children: LinearIssue[];
}

export interface LinearIssuesResponse {
  configured: boolean;
  issues: LinearIssue[];
  detail?: string | null;
}

/** Optional button rendered on a toast, used for undo. */
