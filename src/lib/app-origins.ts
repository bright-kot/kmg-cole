// The Android app (Capacitor) runs the interface from files inside the APK, at https://localhost.
// Its server-function calls go to the hosted site, so the server must accept that origin — and
// only that one. Pure helpers, tested in src/test/app-origins.test.ts.

/** Origins of the KMG École mobile app (Android WebView; iOS would be capacitor://localhost). */
export const APP_ORIGINS = ["https://localhost", "capacitor://localhost"] as const;

export function isAppOrigin(origin: string | null | undefined): boolean {
  return !!origin && (APP_ORIGINS as readonly string[]).includes(origin);
}

/**
 * CSRF rule for server functions: same-origin as before, or a cross-site request coming from the
 * mobile app. Any other site is refused.
 */
export function allowServerFnRequest(opts: {
  secFetchSite: string | null;
  origin: string | null;
  requestOrigin: string;
}): boolean {
  const { secFetchSite, origin, requestOrigin } = opts;
  if (secFetchSite !== null) {
    if (secFetchSite === "same-origin") return true;
    return secFetchSite === "cross-site" && isAppOrigin(origin);
  }
  if (origin !== null) return origin === requestOrigin || isAppOrigin(origin);
  return false;
}

/** CORS headers granted to the mobile app only. */
export function corsHeaders(origin: string): Record<string, string> {
  return {
    "Access-Control-Allow-Origin": origin,
    "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
    "Access-Control-Allow-Headers": "authorization, content-type, accept, x-tsr-serverfn",
    "Access-Control-Max-Age": "86400",
    Vary: "Origin",
  };
}

/** In the app, relative server-function URLs must point to the hosted site. */
export function toApiUrl(url: string, apiOrigin: string | undefined): string {
  if (!apiOrigin || !url.startsWith("/_serverFn/")) return url;
  return apiOrigin.replace(/\/+$/, "") + url;
}
