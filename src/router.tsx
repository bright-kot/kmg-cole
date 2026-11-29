import { QueryClient } from "@tanstack/react-query";
import { createRouter } from "@tanstack/react-router";
import { routeTree } from "./routeTree.gen";
import { installMobileFetch } from "./lib/mobile";

// Android app: server-function calls go to the hosted site.
installMobileFetch();

export const getRouter = () => {
  // One client per request: a module-level QueryClient leaks cached data between SSR requests.
  const queryClient = new QueryClient({
    // offlineFirst: queries still run without network so the IndexedDB cache can answer.
    defaultOptions: {
      queries: { networkMode: "offlineFirst", retry: 1, staleTime: 30_000 },
      mutations: { networkMode: "always" },
    },
  });

  const router = createRouter({
    routeTree,
    context: { queryClient },
    scrollRestoration: true,
    // Lets Query own freshness; set caching defaults on the QueryClient, not the router.
    defaultPreloadStaleTime: 0,
  });

  return router;
};
