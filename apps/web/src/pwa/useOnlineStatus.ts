import { useSyncExternalStore } from "react";

function subscribe(onChange: () => void): () => void {
  window.addEventListener("online", onChange);
  window.addEventListener("offline", onChange);
  return () => {
    window.removeEventListener("online", onChange);
    window.removeEventListener("offline", onChange);
  };
}

const getSnapshot = () => navigator.onLine;
// No navigator during server rendering: assume online.
const getServerSnapshot = () => true;

/**
 * `navigator.onLine`, kept in sync with the browser's online/offline events.
 * It reports whether the device has a network connection, not whether the
 * server is reachable.
 */
export function useOnlineStatus(): boolean {
  return useSyncExternalStore(subscribe, getSnapshot, getServerSnapshot);
}
