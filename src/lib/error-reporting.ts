// Single place to report runtime errors. Logs to the console today; plug a monitoring
// service (Sentry, GlitchTip…) in here later — its DSN goes in an environment variable.
export function reportError(error: unknown, context: Record<string, unknown> = {}) {
  console.error("[KMG École]", error, {
    route: typeof window !== "undefined" ? window.location.pathname : undefined,
    ...context,
  });
}
