import { useCallback, useEffect, useState } from "react";
import { api } from "../api/client";
import type { SyncStatus } from "../types";

interface SyncControlProps {
  onToast: (msg: string, type?: "info" | "error") => void;
  onSynced?: () => void;
}

function formatSynced(iso: string | null): string {
  if (!iso) return "never synced";
  const then = new Date(iso).getTime();
  if (!Number.isFinite(then)) return "never synced";
  const minutes = Math.max(0, Math.round((Date.now() - then) / 60000));
  if (minutes < 1) return "synced just now";
  if (minutes < 60) return `synced ${minutes}m ago`;
  const hours = Math.round(minutes / 60);
  return `synced ${hours}h ago`;
}

function providerLabel(status: SyncStatus, id: string): string {
  const provider = status.providers.find((item) => item.id === id);
  if (!provider) return "";
  if (provider.connected) return provider.label;
  if (provider.configured && provider.mode === "pull") return "";
  return `${provider.label} not connected`;
}

export function SyncControl({ onToast, onSynced }: SyncControlProps) {
  const [status, setStatus] = useState<SyncStatus | null>(null);
  const [busy, setBusy] = useState<"pull" | "push" | null>(null);

  const load = useCallback(async () => {
    try {
      setStatus(await api.syncStatus());
    } catch {
      setStatus(null);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    if (params.get("sync") === "gmail" || params.get("sync") === "outlook") {
      onToast(`${params.get("sync") === "gmail" ? "Gmail" : "Outlook"} connected`, "info");
      params.delete("sync");
      const next = params.toString();
      window.history.replaceState({}, "", next ? `?${next}` : window.location.pathname);
      void load();
    } else if (params.get("sync_error")) {
      onToast("Could not connect that account", "error");
      params.delete("sync_error");
      const next = params.toString();
      window.history.replaceState({}, "", next ? `?${next}` : window.location.pathname);
    }
  }, [load, onToast]);

  const run = async (kind: "pull" | "push") => {
    setBusy(kind);
    try {
      const result = kind === "pull" ? await api.syncPull() : await api.syncPush();
      setStatus(result);
      const lines = result.summary?.filter(Boolean) ?? [];
      onToast(lines.join(" ") || (kind === "pull" ? "Pull finished" : "Push finished"), "info");
      onSynced?.();
    } catch (err) {
      onToast(err instanceof Error ? err.message : "Sync failed", "error");
    } finally {
      setBusy(null);
    }
  };

  if (!status) return null;

  const gmail = status.providers.find((item) => item.id === "gmail");
  const outlook = status.providers.find((item) => item.id === "outlook");

  return (
    <div className="flex flex-wrap items-center gap-2 text-sm" data-testid="sync-control">
      <span className="text-stone-500">Sync</span>
      <button
        type="button"
        className="min-h-10 px-2 border rounded inline-flex items-center gap-1"
        onClick={() => void run("pull")}
        disabled={busy != null}
        data-testid="sync-pull"
      >
        Pull
        <Badge count={status.pull_pending} />
      </button>
      <button
        type="button"
        className="min-h-10 px-2 border rounded inline-flex items-center gap-1"
        onClick={() => void run("push")}
        disabled={busy != null}
        data-testid="sync-push"
      >
        Push
        <Badge count={status.push_pending} />
      </button>
      <span className="text-xs text-stone-500" data-testid="sync-last">
        {formatSynced(status.last_synced_at)}
      </span>
      <span className="text-xs text-stone-600">
        {[providerLabel(status, "linear"), providerLabel(status, "gmail"), providerLabel(status, "outlook")]
          .filter(Boolean)
          .join(" · ")}
      </span>
      {gmail?.configured && !gmail.connected && (
        <a className="text-xs underline min-h-10 inline-flex items-center" href="/api/sync/connect/gmail">
          Connect Gmail
        </a>
      )}
      {outlook?.configured && !outlook.connected && (
        <a className="text-xs underline min-h-10 inline-flex items-center" href="/api/sync/connect/outlook">
          Connect Outlook
        </a>
      )}
    </div>
  );
}

function Badge({ count }: { count: number }) {
  return (
    <span className="min-w-5 px-1 rounded-full bg-stone-800 text-white text-[10px] leading-4 text-center">
      {count}
    </span>
  );
}
