/**
 * Registers /sw.js, the worker that keeps the app openable offline.
 *
 * Production builds only: in dev a worker would serve stale files over Vite's
 * hot reload. Browsers also refuse workers outside a secure context (HTTPS or
 * localhost), so on plain HTTP this quietly does nothing.
 */
export function registerServiceWorker(): void {
  try {
    if (!import.meta.env.PROD) return;
    if (typeof window === "undefined" || !window.isSecureContext) return;
    if (!("serviceWorker" in navigator)) return;

    const register = () => {
      navigator.serviceWorker.register("/sw.js", { scope: "/" }).catch((error: unknown) => {
        console.warn("Service worker registration failed", error);
      });
    };

    // Registering after load keeps the worker's precache downloads from
    // competing with the first render.
    if (document.readyState === "complete") register();
    else window.addEventListener("load", register, { once: true });
  } catch (error) {
    console.warn("Service worker registration failed", error);
  }
}
