// Standard TanStack Start build (no hosting-specific wrapper).
// Server target: Node by default (`node .output/server/index.mjs`). Override with
// NITRO_PRESET=cloudflare-module, vercel, netlify… to deploy elsewhere.
import tailwindcss from "@tailwindcss/vite";
import { tanstackStart } from "@tanstack/react-start/plugin/vite";
import viteReact from "@vitejs/plugin-react";
import { nitro } from "nitro/vite";
import { fileURLToPath } from "node:url";
import { defineConfig } from "vite";
import { VitePWA } from "vite-plugin-pwa";
import tsConfigPaths from "vite-tsconfig-paths";

// Android app (npm run build:mobile): the whole interface is prerendered as a single page
// (dist/client/index.html + assets) that Capacitor packs into the APK. No Nitro server and no
// service worker there: the APK talks to the hosted site for server functions.
const MOBILE = process.env["MOBILE"] === "1";

export default defineConfig(({ command }) => ({
  resolve: {
    alias: { "@": fileURLToPath(new URL("./src", import.meta.url)) },
    dedupe: [
      "react",
      "react-dom",
      "react/jsx-runtime",
      "react/jsx-dev-runtime",
      "@tanstack/react-query",
      "@tanstack/query-core",
    ],
  },
  plugins: [
    tsConfigPaths({ projects: ["./tsconfig.json"] }),
    tailwindcss(),
    // Redirect TanStack Start's bundled server entry to src/server.ts (our SSR error wrapper).
    tanstackStart({
      server: { entry: "server" },
      ...(MOBILE
        ? { spa: { enabled: true, prerender: { outputPath: "/index", autoSubfolderIndex: false } } }
        : {}),
    }),
    ...(command === "build" && !MOBILE ? [nitro({ defaultPreset: "node-server" })] : []),
    viteReact(),
    ...(MOBILE
      ? []
      : [
          VitePWA({
            registerType: "autoUpdate",
            injectRegister: null,
            strategies: "generateSW",
            filename: "sw.js",
            // Client files of the Nitro build: .output/public (node-server), .vercel/output/static on Vercel.
            outDir: process.env["VERCEL"] ? ".vercel/output/static" : ".output/public",
            devOptions: { enabled: false },
            manifest: false,
            workbox: {
              navigateFallback: null,
              globPatterns: ["**/*.{js,css,svg,png,ico,woff2}"],
              runtimeCaching: [
                {
                  urlPattern: ({ request }) => request.mode === "navigate",
                  handler: "NetworkFirst",
                  options: { networkTimeoutSeconds: 4 },
                },
                {
                  urlPattern: ({ url, sameOrigin }) =>
                    sameOrigin && url.pathname.startsWith("/assets/"),
                  handler: "CacheFirst",
                  options: { cacheName: "kmg-assets" },
                },
              ],
            },
          }),
        ]),
  ],
}));
