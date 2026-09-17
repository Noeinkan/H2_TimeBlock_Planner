import { createContext, useContext } from "react";

export type ToastKind = "info" | "success" | "error";

export interface ToastAction {
  label: string;
  onClick: () => void;
}

export interface ToastOptions {
  kind?: ToastKind;
  /** A single button inside the toast, e.g. "Undo". */
  action?: ToastAction;
  durationMs?: number;
}

export interface ToastApi {
  show: (message: string, options?: ToastOptions) => number;
  dismiss: (id: number) => void;
}

const noop: ToastApi = { show: () => 0, dismiss: () => {} };

// Components rendered without a provider (unit tests, isolated previews) get a
// silent no-op instead of a crash.
export const ToastContext = createContext<ToastApi>(noop);

export function useToast(): ToastApi {
  return useContext(ToastContext);
}
