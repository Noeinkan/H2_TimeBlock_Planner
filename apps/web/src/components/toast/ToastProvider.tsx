import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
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
        className="fixed bottom-4 right-4 left-4 sm:left-auto z-[60] flex flex-col items-end gap-2 print:hidden"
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

  const bg =
    toast.kind === "error" ? "bg-red-600" : toast.kind === "success" ? "bg-emerald-700" : "bg-stone-800";

  return (
    <div
      className={`px-4 py-2 rounded-lg shadow-lg text-white ${bg} flex items-start gap-3 max-w-sm`}
      role={toast.kind === "error" ? "alert" : "status"}
    >
      <div className="flex-1">{toast.message}</div>
      {toast.action && (
        <button
          type="button"
          className="text-sm font-semibold underline"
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
        className="text-sm opacity-80 hover:opacity-100"
        onClick={() => onDismiss(toast.id)}
      >
        ×
      </button>
    </div>
  );
}
