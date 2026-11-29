import { IS_MOBILE_APP } from "./mobile";

// Single service-worker registrar. Never registers in dev or inside an iframe.
function refused(): boolean {
  if (!import.meta.env.PROD) return true;
  // Android app: the files are already inside the APK.
  if (IS_MOBILE_APP) return true;
  if (window.self !== window.top) return true;
  if (new URLSearchParams(window.location.search).get("sw") === "off") return true;
  return false;
}

export async function registerPwa() {
  if (!("serviceWorker" in navigator)) return;
  if (refused()) {
    const regs = await navigator.serviceWorker.getRegistrations();
    await Promise.all(
      regs.filter((r) => r.active?.scriptURL.endsWith("/sw.js")).map((r) => r.unregister()),
    );
    return;
  }
  try {
    const reg = await navigator.serviceWorker.register("/sw.js", { scope: "/" });
    try {
      const cache = await caches.open(`workbox-runtime-${reg.scope}`);
      const hit = await cache.match(location.pathname);
      if (!hit) await cache.add(location.pathname);
    } catch {
      /* ignore */
    }
  } catch {
    /* ignore */
  }
}
