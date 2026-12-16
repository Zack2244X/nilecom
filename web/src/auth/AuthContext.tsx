import { createContext, useContext, useEffect, useMemo, useState, ReactNode } from "react";
import i18n from "../i18n";
import { bootSession, login as apiLogin, logout as apiLogout, MeProfile } from "./session";
import { queryClient } from "../api/queryClient";

type Theme = "light" | "dark";

interface AuthState {
  ready: boolean;
  profile: MeProfile | null;
  theme: Theme;
  language: "ar" | "en";
  login: (email: string, password: string) => Promise<MeProfile>;
  logout: () => Promise<void>;
  toggleTheme: () => void;
  toggleLanguage: () => void;
}

const AuthContext = createContext<AuthState | null>(null);

function initialTheme(): Theme {
  const stored = localStorage.getItem("nile_theme");
  if (stored === "light" || stored === "dark") return stored;
  return window.matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light";
}

export function AuthProvider({ children }: { children: ReactNode }) {
  const [ready, setReady] = useState(false);
  const [profile, setProfile] = useState<MeProfile | null>(null);
  const [theme, setTheme] = useState<Theme>(initialTheme);
  const [language, setLanguage] = useState<"ar" | "en">(i18n.language === "en" ? "en" : "ar");

  useEffect(() => {
    document.documentElement.classList.toggle("dark", theme === "dark");
    localStorage.setItem("nile_theme", theme);
  }, [theme]);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      const ok = await bootSession();
      if (cancelled) return;
      if (ok) {
        try {
          const { fetchMe } = await import("./session");
          setProfile(await fetchMe());
        } catch {
          setProfile(null);
        }
      }
      setReady(true);
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  const value = useMemo<AuthState>(
    () => ({
      ready,
      profile,
      theme,
      language,
      async login(email, password) {
        await apiLogin(email, password);
        const { fetchMe } = await import("./session");
        const me = await fetchMe();
        setProfile(me);
        queryClient.clear();
        return me;
      },
      async logout() {
        await apiLogout();
        setProfile(null);
        // Wipe the whole per-user cache: nothing remains in localStorage.
        queryClient.removeQueries();
        queryClient.clear();
        localStorage.removeItem(`nile-query-cache`);
        window.location.assign("/login");
      },
      toggleTheme: () => setTheme((t) => (t === "light" ? "dark" : "light")),
      toggleLanguage: () => {
        const next = language === "ar" ? "en" : "ar";
        i18n.changeLanguage(next);
        i18n.services.formatter?.add?.("noop", () => "");
        document.documentElement.lang = next;
        document.documentElement.dir = next === "ar" ? "rtl" : "ltr";
        localStorage.setItem("nile_lang", next);
        setLanguage(next);
      },
    }),
    [ready, profile, theme, language]
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthState {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error("useAuth must be used within AuthProvider");
  return ctx;
}
