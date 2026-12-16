import axios, { AxiosError, AxiosInstance } from "axios";

// Typed API client: the ONLY place allowed to touch the network.
// - Access token lives in module memory only (never localStorage/sessionStorage).
// - On 401 TOKEN_EXPIRED a single-flight refresh runs ONCE across all tabs of the
//   same origin (Web Locks elect a leader; BroadcastChannel shares the result),
//   then the original request is retried exactly once.
// - Financial mutations are disabled offline.

export type Role = "CUSTOMER" | "ADMIN";
export type UserKind = "CUSTOMER" | "EMPLOYEE";

export interface AuthUser {
  id: number;
  name: string;
  role: Role;
  kind: UserKind;
}

let accessToken: string | null = null;
let currentUser: AuthUser | null = null;

const REFRESH_LOCK = "nile-refresh-lock";
const CHANNEL = "nile-auth-channel";
const CSRF_COOKIE = "nile_csrf";

type Listener = (event: { type: "refresh-done"; ok: boolean; token: string | null; user: AuthUser | null }) => void;
const listeners = new Set<Listener>();

function csrfToken(): string {
  const match = document.cookie.match(new RegExp(`(?:^|; )${CSRF_COOKIE}=([^;]*)`));
  return match ? decodeURIComponent(match[1]!) : "";
}

export function setSession(token: string | null, user: AuthUser | null): void {
  accessToken = token;
  currentUser = user;
}

export function getAccessToken(): string | null {
  return accessToken;
}

export function getCurrentUser(): AuthUser | null {
  return currentUser;
}

function broadcast(type: "refresh-done", ok: boolean, token: string | null, user: AuthUser | null): void {
  channel?.postMessage({ type, ok, token, user });
}

let channel: BroadcastChannel | null = null;
if (typeof BroadcastChannel !== "undefined") {
  channel = new BroadcastChannel(CHANNEL);
  channel.onmessage = (event) => {
    const data = event.data as { type: string; ok?: boolean; token?: string | null; user?: AuthUser | null };
    if (data.type === "refresh-done") {
      setSession(data.token ?? null, data.user ?? null);
      listeners.forEach((l) => l({ type: "refresh-done", ok: !!data.ok, token: data.token ?? null, user: data.user ?? null }));
    }
  };
}

const api: AxiosInstance = axios.create({
  baseURL: "/api/v1",
  withCredentials: true,
  headers: { "Content-Type": "application/json" },
});

api.interceptors.request.use((config) => {
  if (accessToken) {
    config.headers.Authorization = `Bearer ${accessToken}`;
  }
  if (config.method && config.method !== "get") {
    config.headers["X-CSRF-Token"] = csrfToken();
  }
  return config;
});

async function doRefreshCall(): Promise<{ ok: boolean; token: string | null; user: AuthUser | null }> {
  try {
    const res = await axios.post("/api/v1/auth/refresh", null, {
      withCredentials: true,
      headers: { "X-CSRF-Token": csrfToken() },
    });
    const data = res.data.data as { accessToken: string; user: AuthUser };
    // The leader stores the new access token locally too: BroadcastChannel never
    // delivers to its own sender context.
    setSession(data.accessToken, data.user);
    return { ok: true, token: data.accessToken, user: data.user };
  } catch {
    return { ok: false, token: null, user: null };
  }
}

function waitForBroadcastResult(timeoutMs = 12_000): Promise<{ ok: boolean; token: string | null; user: AuthUser | null }> {
  return new Promise((resolve) => {
    const timer = setTimeout(() => {
      listeners.delete(listener);
      resolve({ ok: false, token: null, user: null });
    }, timeoutMs);
    const listener: Listener = (event) => {
      clearTimeout(timer);
      listeners.delete(listener);
      resolve(event);
    };
    listeners.add(listener);
  });
}

// Single-flight refresh across tabs. The lock holder refreshes; everyone else
// waits for the shared broadcast result. No double rotation, ever.
let localRefreshPromise: Promise<{ ok: boolean; token: string | null; user: AuthUser | null }> | null = null;

export async function refreshSession(): Promise<boolean> {
  if (localRefreshPromise) return (await localRefreshPromise).ok;

  localRefreshPromise = (async () => {
    const locks = (navigator as Navigator & { locks?: LockManager }).locks;
    if (locks?.request) {
      let acquired = true;
      const result = await locks.request(
        REFRESH_LOCK,
        { ifAvailable: true },
        async (lock) => {
          if (!lock) {
            acquired = false;
            // Another tab is the leader: wait for its broadcast result.
            const broadcasted = await waitForBroadcastResult();
            if (broadcasted.token) return broadcasted;
            return { ok: false, token: null, user: null };
          }
          const result = await doRefreshCall();
          broadcast("refresh-done", result.ok, result.token, result.user);
          return result;
        }
      );
      if (acquired) return result;
      const waited = await waitForBroadcastResult().then((r) => (r.token ? r : null));
      if (waited) return waited;
      return result;
    }
    // Fallback: in-tab single flight only.
    const result = await doRefreshCall();
    broadcast("refresh-done", result.ok, result.token, result.user);
    return result;
  })();

  try {
    return (await localRefreshPromise).ok;
  } finally {
    localRefreshPromise = null;
  }
}

interface LockManager {
  request<R>(name: string, callback: (lock: unknown) => Promise<R>): Promise<R>;
  request<R>(name: string, options: { ifAvailable: boolean }, callback: (lock: unknown | null) => Promise<R>): Promise<R>;
}

export interface ApiFailure {
  code: string;
  message: string;
  details?: unknown;
}

export function failureOf(error: unknown): ApiFailure {
  if (error instanceof AxiosError && error.response?.data?.error) {
    const e = error.response.data.error as ApiFailure;
    return { code: e.code, message: e.message, details: e.details };
  }
  if (error instanceof AxiosError) {
    return { code: "NETWORK", message: error.message };
  }
  return { code: "UNKNOWN", message: String((error as Error)?.message ?? error) };
}

let onSessionDead: (() => void) | null = null;
export function setSessionDeadHandler(handler: () => void): void {
  onSessionDead = handler;
}

api.interceptors.response.use(
  (response) => response,
  async (error: AxiosError) => {
    const original = error.config as (typeof error.config & { _retried?: boolean }) | undefined;
    const status = error.response?.status;
    const code = (error.response?.data as { error?: { code?: string } })?.error?.code;

    if (status === 401 && original && !original._retried) {
      original._retried = true;
      const ok = await refreshSession();
      if (ok && accessToken) {
        original.headers.set("Authorization", `Bearer ${accessToken}`);
        return api.request(original);
      }
      if (code === "TOKEN_EXPIRED" || code === "UNAUTHENTICATED") {
        onSessionDead?.();
      }
    }
    return Promise.reject(error);
  }
);

export function assertOnline(): void {
  if (typeof navigator !== "undefined" && navigator.onLine === false) {
    throw new Error("OFFLINE");
  }
}

export default api;
