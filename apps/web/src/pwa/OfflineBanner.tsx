import { WifiOff } from "lucide-react";
import { useOnlineStatus } from "./useOnlineStatus";

/** Slim notice shown while the device has no connection; nothing when online. */
export function OfflineBanner() {
  const online = useOnlineStatus();
  if (online) return null;
  return (
    <div
      role="status"
      className="flex items-center justify-center gap-2 border-b border-amber-200 bg-amber-50 px-4 py-1.5 text-center text-sm text-amber-900 print:hidden"
    >
      <WifiOff className="h-4 w-4 shrink-0" aria-hidden />
      <span>You're offline. Showing the last copy loaded on this device; changes won't save until you reconnect.</span>
    </div>
  );
}
