import { NavLink, Outlet, useNavigate } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { useAuth } from "../auth/AuthContext";
import { OfflineBanner } from "../components/ui";

// Isolated admin layout: completely separate chrome from the customer portal.

export default function AdminLayout() {
  const { t } = useTranslation();
  const { profile, logout, language, toggleLanguage, theme, toggleTheme } = useAuth();
  const navigate = useNavigate();

  const items = [
    { to: "/admin", icon: "fa-gauge-high", label: t("nav.dashboard"), end: true },
    { to: "/admin/customers", icon: "fa-users", label: t("nav.customers"), end: false },
    { to: "/admin/lines", icon: "fa-sim-card", label: t("nav.inventory"), end: false },
    { to: "/admin/plans", icon: "fa-box", label: t("nav.plans"), end: false },
    { to: "/admin/transactions", icon: "fa-money-bill-transfer", label: t("nav.transactions"), end: false },
    { to: "/admin/tickets", icon: "fa-headset", label: t("nav.adminTickets"), end: false },
  ];

  return (
    <div className="min-h-screen bg-bg">
      <OfflineBanner />
      <div className="mx-auto flex max-w-7xl">
        <aside className="sticky top-0 hidden h-screen w-60 shrink-0 flex-col border-e border-border bg-surface p-4 lg:flex">
          <div className="mb-6 flex items-center gap-3 px-2">
            <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-primary text-white" aria-hidden="true">
              <i className="fa-solid fa-shield-halved" />
            </span>
            <div>
              <p className="font-heading text-sm font-extrabold">{t("admin.dashboard")}</p>
              <p className="text-xs text-muted">{profile?.name}</p>
            </div>
          </div>
          <nav className="flex-1 space-y-1">
            {items.map((item) => (
              <NavLink
                key={item.to}
                to={item.to}
                end={item.end}
                className={({ isActive }) =>
                  `flex items-center gap-3 rounded-card px-4 py-2.5 text-sm font-semibold transition-colors ${isActive ? "bg-primary/10 text-primary" : "text-muted hover:bg-muted/5"}`
                }
              >
                <i className={`fa-solid ${item.icon}`} aria-hidden="true" />
                {item.label}
              </NavLink>
            ))}
          </nav>
          <div className="space-y-2 border-t border-border pt-4">
            <button onClick={toggleLanguage} className="w-full rounded-card px-4 py-2 text-start text-xs font-semibold text-muted hover:bg-muted/5">
              {t("common.language")}
            </button>
            <button onClick={toggleTheme} className="w-full rounded-card px-4 py-2 text-start text-xs font-semibold text-muted hover:bg-muted/5">
              <i className={`fa-solid ${theme === "light" ? "fa-moon" : "fa-sun"} me-2`} aria-hidden="true" />
              {t("common.theme")}
            </button>
            <button
              onClick={async () => {
                await logout();
                navigate("/login", { replace: true });
              }}
              className="w-full rounded-card px-4 py-2 text-start text-xs font-semibold text-danger hover:bg-danger/5"
            >
              <i className="fa-solid fa-right-from-bracket me-2" aria-hidden="true" />
              {t("common.logout")}
            </button>
          </div>
        </aside>

        <div className="min-w-0 flex-1">
          <header className="sticky top-0 z-30 border-b border-border bg-surface/90 px-4 py-3 backdrop-blur lg:hidden">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-primary text-white" aria-hidden="true">
                  <i className="fa-solid fa-shield-halved" />
                </span>
                <span className="font-heading text-sm font-extrabold">{t("admin.dashboard")}</span>
              </div>
              <div className="flex items-center gap-2">
                <button onClick={toggleLanguage} className="rounded-pill border border-border px-2.5 py-1.5 text-xs font-semibold">
                  {t("common.language")}
                </button>
                <button
                  onClick={async () => {
                    await logout();
                    navigate("/login", { replace: true });
                  }}
                  className="rounded-pill border border-border px-2.5 py-1.5 text-xs font-semibold text-danger"
                >
                  <i className="fa-solid fa-right-from-bracket" aria-hidden="true" />
                </button>
              </div>
            </div>
            <nav className="mt-2 flex gap-1 overflow-x-auto pb-1">
              {items.map((item) => (
                <NavLink
                  key={item.to}
                  to={item.to}
                  end={item.end}
                  className={({ isActive }) =>
                    `shrink-0 rounded-pill px-3 py-1.5 text-xs font-semibold ${isActive ? "bg-primary/10 text-primary" : "text-muted"}`
                  }
                >
                  <i className={`fa-solid ${item.icon} me-1`} aria-hidden="true" />
                  {item.label}
                </NavLink>
              ))}
            </nav>
          </header>
          <main className="p-4 lg:p-6">
            <Outlet />
          </main>
        </div>
      </div>
      <span className="hidden">{language}</span>
    </div>
  );
}
