import api, { assertOnline, failureOf, refreshSession, setSession, setSessionDeadHandler, getCurrentUser } from "../api/client";

// Auth session: silent refresh on boot before protected routes render,
// login/logout with cache wipe, in-memory token only.

export interface MeProfile {
  id: number;
  name: string;
  email: string | null;
  role: "CUSTOMER" | "ADMIN";
  kind: "CUSTOMER" | "EMPLOYEE";
  status?: string;
  jobRole?: string;
  branch?: { id: number; name: string };
}

export async function bootSession(): Promise<boolean> {
  const ok = await refreshSession();
  return ok;
}

export async function login(email: string, password: string): Promise<{ user: { id: number; name: string; role: "CUSTOMER" | "ADMIN"; kind: "CUSTOMER" | "EMPLOYEE" } }> {
  const res = await api.post("/auth/login", { Email: email, Password: password });
  const data = res.data.data as { accessToken: string; user: { id: number; name: string; role: "CUSTOMER" | "ADMIN"; kind: "CUSTOMER" | "EMPLOYEE" } };
  setSession(data.accessToken, data.user);
  return { user: data.user };
}

export async function logout(): Promise<void> {
  try {
    await api.post("/auth/logout", {});
  } catch {
    // Session may already be dead; the cookie clear below still applies.
  }
  setSession(null, null);
}

export async function fetchMe(): Promise<MeProfile> {
  const res = await api.get("/auth/me");
  return res.data.data as MeProfile;
}

export function getCurrentSessionUser() {
  return getCurrentUser();
}

export function registerSessionDead(handler: () => void): void {
  setSessionDeadHandler(handler);
}

export { assertOnline, failureOf };
