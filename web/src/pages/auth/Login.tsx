import { useTranslation } from "react-i18next";
import { useState } from "react";
import { useNavigate } from "react-router-dom";
import { motion } from "framer-motion";
import { useAuth } from "../../auth/AuthContext";
import { Button, Input } from "../../components/ui";
import { failureOf } from "../../api/client";

export default function Login() {
  const { t } = useTranslation();
  const { login, toggleLanguage, toggleTheme, theme } = useAuth();
  const navigate = useNavigate();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setLoading(true);
    try {
      const me = await login(email.trim(), password);
      navigate(me.role === "ADMIN" ? "/admin" : "/", { replace: true });
    } catch (err) {
      const failure = failureOf(err);
      setError(failure.code === "RATE_LIMITED" ? t("auth.locked") : t("auth.invalid"));
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="grid min-h-screen lg:grid-cols-2">
      <div className="hero-mesh relative hidden flex-col justify-between p-10 text-white lg:flex" aria-hidden="true">
        <div className="flex items-center gap-3">
          <span className="flex h-11 w-11 items-center justify-center rounded-xl bg-white/10 text-lg">
            <i className="fa-solid fa-signal" />
          </span>
          <span className="font-heading text-xl font-extrabold">{t("app.name")}</span>
        </div>
        <div className="space-y-4">
          <h1 className="text-4xl font-extrabold leading-snug">{t("auth.welcome")}</h1>
          <p className="max-w-md text-white/80">{t("auth.valueLine")}</p>
          <div className="mt-6 flex gap-3 text-sm">
            <span className="rounded-pill bg-white/10 px-4 py-2"><i className="fa-solid fa-wallet me-2" />{t("home.recharge")}</span>
            <span className="rounded-pill bg-white/10 px-4 py-2"><i className="fa-solid fa-sim-card me-2" />{t("home.buyPlan")}</span>
            <span className="rounded-pill bg-white/10 px-4 py-2"><i className="fa-solid fa-receipt me-2" />{t("home.openTicket")}</span>
          </div>
        </div>
        <p className="text-xs text-white/50">{t("app.sandbox")} · NilePay</p>
      </div>

      <div className="flex items-center justify-center bg-bg p-6">
        <motion.div
          initial={{ opacity: 0, y: 12 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.25 }}
          className="w-full max-w-sm"
        >
          <div className="mb-6 flex items-center justify-between">
            <div className="flex items-center gap-2 lg:hidden">
              <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-primary text-white">
                <i className="fa-solid fa-signal" aria-hidden="true" />
              </span>
              <span className="font-heading font-extrabold">{t("app.name")}</span>
            </div>
            <div className="flex items-center gap-2">
              <button onClick={toggleLanguage} className="rounded-pill border border-border px-3 py-1.5 text-xs font-semibold hover:border-primary">
                {t("common.language")}
              </button>
              <button onClick={toggleTheme} className="rounded-pill border border-border px-3 py-1.5 text-xs font-semibold hover:border-primary" aria-label={t("common.theme")}>
                <i className={`fa-solid ${theme === "light" ? "fa-moon" : "fa-sun"}`} aria-hidden="true" />
              </button>
            </div>
          </div>

          <h2 className="text-2xl font-extrabold">{t("common.login")}</h2>
          <p className="mt-1 text-sm text-muted">{t("auth.valueLine")}</p>

          <form onSubmit={submit} className="mt-6 space-y-4">
            <Input label={t("auth.email")} type="email" dir="ltr" value={email} onChange={(e) => setEmail(e.target.value)} required autoComplete="email" />
            <Input label={t("auth.password")} type="password" dir="ltr" value={password} onChange={(e) => setPassword(e.target.value)} required autoComplete="current-password" />
            {error ? (
              <p className="rounded-card bg-danger/10 px-4 py-3 text-sm text-danger" role="alert">
                {error}
              </p>
            ) : null}
            <Button type="submit" full loading={loading} icon="fa-arrow-right-to-bracket">
              {t("auth.submit")}
            </Button>
          </form>

          <div className="mt-8 rounded-card border border-dashed border-border p-4 text-xs text-muted" dir="ltr">
            <p className="mb-1 font-semibold" dir="auto">{t("common.demoAccounts")}</p>
            <p>{t("common.customerDemo")}</p>
            <p>{t("common.adminDemo")}</p>
          </div>
        </motion.div>
      </div>
    </div>
  );
}
