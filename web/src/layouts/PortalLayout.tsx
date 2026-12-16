import { NavLink, Outlet, useNavigate } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { useAuth } from "../auth/AuthContext";
import { OfflineBanner } from "../components/ui";

// Customer portal layout: bottom action bar on mobile (thumb reach per the
// experience rules), side rail on large screens.

export default function PortalLayout() {
  const { t } = useTranslation();
  const { profile, logout, language, toggleLanguage, theme, toggleTheme } = useAuth();
  const navigate = useNavigate();

  const items = [
    { to: "/", icon: "fa-house", label: t("nav.home") },
    { to: "/plans", icon: "fa-sim-card", label: t("nav.plans") },
    { to: "/usage", icon: "fa-chart-pie", label: t("nav.usage") },
    { to: "/transactions", icon: "fa-receipt", label: t("nav.transactions") },
    { to: "/tickets", icon: "fa-headset", label: t("nav.tickets") },
  ];

  return (
    <div className="min-h-screen bg-bg pb-24 md:pb-0">
      <OfflineBanner />
      <header className="sticky top-0 z-30 border-b border-border bg-surface/90 backdrop-blur">
        <div className="mx-auto flex max-w-6xl items-center justify-between px-4 py-3">
          <div className="flex items-center gap-3">
            <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-primary text-white" aria-hidden="true">
              <i className="fa-solid fa-signal" />
            </span>
            <div>
              <p className="font-heading text-sm font-extrabold">{t("app.name")}</p>
              <p className="text-xs text-muted">{profile?.name}</p>
            </div>
          </div>
          <nav className="hidden items-center gap-1 md:flex">
            {items.map((item) => (
              <NavLink
                key={item.to}
                to={item.to}
                end={item.to === "/"}
                className={({ isActive }) =>
                  `rounded-pill px-4 py-2 text-sm font-semibold transition-colors ${isActive ? "bg-primary/10 text-primary" : "text-muted hover:text-primary"}`
                }
              >
                <i className={`fa-solid ${item.icon} me-2`} aria-hidden="true" />
                {item.label}
              </NavLink>
            ))}
          </nav>
          <div className="flex items-center gap-2">
            <button onClick={toggleLanguage} className="rounded-pill border border-border px-3 py-1.5 text-xs font-semibold hover:border-primary">
              {t("common.language")}
            </button>
            <button onClick={toggleTheme} className="rounded-pill border border-border px-3 py-1.5 text-xs font-semibold hover:border-primary" aria-label={t("common.theme")}>
              <i className={`fa-solid ${theme === "light" ? "fa-moon" : "fa-sun"}`} aria-hidden="true" />
            </button>
            <button
              onClick={async () => {
                await logout();
                navigate("/login", { replace: true });
              }}
              className="rounded-pill border border-border px-3 py-1.5 text-xs font-semibold text-danger hover:border-danger"
            >
              <i className="fa-solid fa-right-from-bracket me-1" aria-hidden="true" />
              <span className="hidden sm:inline">{t("common.logout")}</span>
            </button>
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-6xl px-4 py-6">
        <Outlet />
      </main>

      {/* Mobile bottom bar: primary actions in thumb reach. */}
      <nav className="fixed inset-x-0 bottom-0 z-30 border-t border-border bg-surface/95 backdrop-blur md:hidden safe-bottom" aria-label={t("nav.home")}>
        <div className="mx-auto grid max-w-md grid-cols-5">
          {items.map((item) => (
            <NavLink
              key={item.to}
              to={item.to}
              end={item.to === "/"}
              className={({ isActive }) =>
                `flex flex-col items-center gap-1 py-2.5 text-[0.7rem] font-semibold ${isActive ? "text-primary" : "text-muted"}`
              }
            >
              <i className={`fa-solid ${item.icon} text-base`} aria-hidden="true" />
              {item.label}
            </NavLink>
          ))}
        </div>
      </nav>
      <span className="hidden">{language}</span>
    </div>
  );
}
