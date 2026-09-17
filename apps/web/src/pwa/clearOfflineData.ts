/** Message understood by public/sw.js. */
export const CLEAR_API_CACHE = "CLEAR_API_CACHE";

/**
 * Deletes the offline copy of API data kept on this device. Call it on sign-out
 * so the next person using the same browser can't read the day offline.
 *
 * Belt and braces: tells the worker to clear its API cache, and also deletes
 * any cache whose name contains "api" directly, in case no worker is running.
 * Never throws.
 */
export async function clearOfflineData(): Promise<void> {
  try {
    if (typeof navigator !== "undefined" && "serviceWorker" in navigator) {
      const worker =
        navigator.serviceWorker.controller ?? (await navigator.serviceWorker.getRegistration())?.active;
      worker?.postMessage({ type: CLEAR_API_CACHE });
    }
  } catch {
    /* no worker to tell: the direct deletion below still runs */
  }

  try {
    if (typeof caches === "undefined") return;
    const names = await caches.keys();
    await Promise.all(names.filter((name) => name.includes("api")).map((name) => caches.delete(name)));
  } catch {
    /* storage unavailable (private mode, blocked site data): nothing to clear */
  }
}
