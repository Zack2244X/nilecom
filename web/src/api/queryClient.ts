import { QueryClient } from "@tanstack/react-query";

// Offline persistence lives in main.tsx (PersistQueryClientProvider):
// localStorage snapshot with a 15-minute TTL, wiped on logout, tokens never stored.

export const CACHE_TTL_MS = 15 * 60 * 1000;

export const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      staleTime: 30_000,
      gcTime: 10 * 60_000,
      retry: 1,
      networkMode: "online",
    },
    mutations: {
      networkMode: "online",
    },
  },
});
