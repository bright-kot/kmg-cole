// Android app build (npm run build:mobile): the interface runs from the APK files, so relative
// server-function calls are sent to the hosted site. No effect on the website build.
import { toApiUrl } from "./app-origins";

/** Hosted site the app talks to (set only for the mobile build). */
export const API_ORIGIN: string | undefined = import.meta.env["VITE_API_ORIGIN"] || undefined;
export const IS_MOBILE_APP = !!API_ORIGIN;

let installed = false;
export function installMobileFetch() {
  if (installed || !IS_MOBILE_APP || typeof window === "undefined") return;
  installed = true;
  const original = window.fetch.bind(window);
  window.fetch = (input: RequestInfo | URL, init?: RequestInit) =>
    original(typeof input === "string" ? toApiUrl(input, API_ORIGIN) : input, init);
}
