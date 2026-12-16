import React from "react";
import ReactDOM from "react-dom/client";
import { BrowserRouter } from "react-router-dom";
import { QueryClientProvider } from "@tanstack/react-query";
import { PersistQueryClientProvider } from "@tanstack/react-query-persist-client";
import type { PersistedClient } from "@tanstack/react-query-persist-client";
import { Toaster } from "react-hot-toast";
import "@fortawesome/fontawesome-free/css/all.min.css";
import "./styles/index.css";
import "./i18n";
import App from "./App";
import { AuthProvider } from "./auth/AuthContext";
import { queryClient } from "./api/queryClient";

const persistOptions = { persistOptions: {
  persister: {
    persistClient: async (client: unknown) => {
      localStorage.setItem("nile-query-cache", JSON.stringify(client));
    },
    restoreClient: async (): Promise<PersistedClient | undefined> => {
      const raw = localStorage.getItem("nile-query-cache");
      if (!raw) return undefined;
      try {
        const parsed = JSON.parse(raw) as { timestamp: number; clientState: unknown };
        // TTL 15 minutes: older snapshots are dropped honestly.
        if (Date.now() - parsed.timestamp > 15 * 60 * 1000) {
          localStorage.removeItem("nile-query-cache");
          return undefined;
        }
        return parsed.clientState as PersistedClient;
      } catch {
        return undefined;
      }
    },
    removeClient: async () => {
      localStorage.removeItem("nile-query-cache");
    },
  },
  maxAge: 15 * 60 * 1000,
    buster: "",
  },
};

ReactDOM.createRoot(document.getElementById("root")!).render(
  <React.StrictMode>
    <QueryClientProvider client={queryClient}>
      <PersistQueryClientProvider client={queryClient} {...persistOptions}>
        <BrowserRouter>
          <AuthProvider>
            <App />
          </AuthProvider>
        </BrowserRouter>
      </PersistQueryClientProvider>
    </QueryClientProvider>
    <Toaster
      position="top-center"
      toastOptions={{
        style: { borderRadius: "1rem", background: "#1A1523", color: "#F2EFF7", fontSize: "0.875rem" },
        duration: 2600,
      }}
    />
  </React.StrictMode>
);
