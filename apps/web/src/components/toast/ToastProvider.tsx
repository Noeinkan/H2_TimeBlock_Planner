import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { CircleAlert, CircleCheck, Info, X } from "lucide-react";
import { ToastContext, type ToastApi, type ToastKind, type ToastOptions } from "./toastContext";

interface Toast {
  id: number;
  message: string;
  kind: ToastKind;
  action?: ToastOptions["action"];
  durationMs: number;
}

const DEFAULT_MS = 4000;
const LONG_MS = 8000;

export function ToastProvider({ children }: { children: ReactNode }) {
  const [toasts, setToasts] = useState<Toast[]>([]);
  const nextId = useRef(0);

  const dismiss = useCallback((id: number) => {
    setToasts((prev) => prev.filter((t) => t.id !== id));
  }, []);

  const show = useCallback((message: string, options: ToastOptions = {}) => {
    const id = ++nextId.current;
    const kind = options.kind ?? "info";
    // Errors and toasts with an action stay up longer: both need reading or a
    // decision, not just a glance.
    const durationMs =
      options.durationMs ?? (kind === "error" || options.action ? LONG_MS : DEFAULT_MS);
    setToasts((prev) => [...prev, { id, message, kind, action: options.action, durationMs }]);
    return id;
  }, []);

  const value = useMemo<ToastApi>(() => ({ show, dismiss }), [show, dismiss]);

  return (
    <ToastContext.Provider value={value}>
      {children}
      <div
        className="pointer-events-none fixed inset-x-3 bottom-[max(0.75rem,env(safe-area-inset-bottom))] z-[60] flex flex-col items-center gap-2 sm:inset-x-auto sm:bottom-5 sm:right-5 sm:items-end print:hidden"
        aria-live="polite"
      >
        {toasts.map((t) => (
          <ToastView key={t.id} toast={t} onDismiss={dismiss} />
        ))}
      </div>
    </ToastContext.Provider>
  );
}

function ToastView({ toast, onDismiss }: { toast: Toast; onDismiss: (id: number) => void }) {
  // onDismiss is stable and the id never changes, so the timer is set once per
  // toast instead of restarting on every parent render.
  useEffect(() => {
    const handle = setTimeout(() => onDismiss(toast.id), toast.durationMs);
    return () => clearTimeout(handle);
  }, [toast.id, toast.durationMs, onDismiss]);

  const Icon = ICONS[toast.kind];

  return (
    <div
      className="pointer-events-auto flex w-full max-w-sm animate-pop-in items-start gap-3 rounded-xl bg-zinc-900 py-2.5 pl-3.5 pr-2 text-sm text-white shadow-pop sm:w-auto sm:min-w-[18rem]"
      role={toast.kind === "error" ? "alert" : "status"}
    >
      <Icon className={`mt-0.5 h-4 w-4 shrink-0 ${ICON_COLORS[toast.kind]}`} aria-hidden />
      <div className="flex-1 py-px leading-snug">{toast.message}</div>
      {toast.action && (
        <button
          type="button"
          className="-my-0.5 rounded-md px-2 py-0.5 font-semibold text-indigo-300 hover:bg-white/10 hover:text-indigo-200"
          onClick={() => {
            toast.action?.onClick();
            onDismiss(toast.id);
          }}
        >
          {toast.action.label}
        </button>
      )}
      <button
        type="button"
        aria-label="Dismiss"
        className="-my-0.5 flex h-6 w-6 items-center justify-center rounded-md text-zinc-400 hover:bg-white/10 hover:text-white"
        onClick={() => onDismiss(toast.id)}
      >
        <X className="h-3.5 w-3.5" aria-hidden />
      </button>
    </div>
  );
}

const ICONS = { info: Info, success: CircleCheck, error: CircleAlert };
const ICON_COLORS = { info: "text-zinc-400", success: "text-emerald-400", error: "text-red-400" };
