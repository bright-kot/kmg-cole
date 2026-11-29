import { createStart, createCsrfMiddleware, createMiddleware } from "@tanstack/react-start";

import { allowServerFnRequest, corsHeaders, isAppOrigin } from "./lib/app-origins";
import { renderErrorPage } from "./lib/error-page";
import { attachSupabaseAuth } from "@/integrations/supabase/auth-attacher";

const errorMiddleware = createMiddleware().server(async ({ next }) => {
  try {
    return await next();
  } catch (error) {
    if (error != null && typeof error === "object" && "statusCode" in error) {
      throw error;
    }
    console.error(error);
    return new Response(renderErrorPage(), {
      status: 500,
      headers: { "content-type": "text/html; charset=utf-8" },
    });
  }
});

// Start installs this automatically when src/start.ts is absent; defining the
// file opts out, so re-add it explicitly to keep server functions protected
// from cross-site requests. The Android app (interface inside the APK, origin
// https://localhost) is the only other origin allowed.
const csrfMiddleware = createCsrfMiddleware({
  filter: (ctx) => ctx.handlerType === "serverFn",
  secFetchSite: (site, ctx) =>
    allowServerFnRequest({
      secFetchSite: site,
      origin: ctx.request.headers.get("Origin"),
      requestOrigin: new URL(ctx.request.url).origin,
    }),
  origin: (origin, ctx) =>
    allowServerFnRequest({
      secFetchSite: null,
      origin,
      requestOrigin: new URL(ctx.request.url).origin,
    }),
});

// CORS for the Android app only: answers the preflight and adds the headers to server-function
// responses. Requests from any other origin are left untouched (and refused by csrfMiddleware).
const appCorsMiddleware = createMiddleware().server(async ({ request, next }) => {
  const origin = request.headers.get("Origin");
  if (!isAppOrigin(origin) || !new URL(request.url).pathname.startsWith("/_serverFn/"))
    return next();
  if (request.method === "OPTIONS")
    return new Response(null, { status: 204, headers: corsHeaders(origin!) });
  const result = await next();
  const headers = new Headers(result.response.headers);
  for (const [k, v] of Object.entries(corsHeaders(origin!))) headers.set(k, v);
  return {
    ...result,
    response: new Response(result.response.body, {
      status: result.response.status,
      statusText: result.response.statusText,
      headers,
    }),
  };
});

// requestMiddleware runs on every request; functionMiddleware only on server functions, where
// client sendContext is unvalidated input. Append to these arrays, never replace them.
// attachSupabaseAuth sends the user's bearer token with every server function call;
// requireSupabaseAuth (server side) needs it.
export const startInstance = createStart(() => ({
  functionMiddleware: [attachSupabaseAuth],
  requestMiddleware: [errorMiddleware, appCorsMiddleware, csrfMiddleware],
}));
