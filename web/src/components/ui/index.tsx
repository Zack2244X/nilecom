import { ButtonHTMLAttributes, InputHTMLAttributes, ReactNode, SelectHTMLAttributes, useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { motion, AnimatePresence } from "framer-motion";
import { formatDateTime } from "../../i18n";
import { useAuth } from "../../auth/AuthContext";

// Unified UI kit (10-technical.md section 4): every screen builds on these only.
// States: loading (skeleton), empty (teaches + suggests), error (human sentence
// + next action), success (live data).

type Variant = "primary" | "secondary" | "ghost" | "danger" | "gold";

interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: Variant;
  loading?: boolean;
  icon?: string;
  full?: boolean;
}

export function Button({ variant = "primary", loading, icon, full, className = "", children, disabled, ...rest }: ButtonProps) {
  const base =
    "inline-flex items-center justify-center gap-2 rounded-pill px-5 py-2.5 text-sm font-semibold transition-all duration-fast min-h-[44px] disabled:opacity-50 disabled:cursor-not-allowed focus-visible:outline-2";
  const variants: Record<Variant, string> = {
    primary: "bg-primary text-white hover:bg-primary-strong",
    secondary: "bg-surface text-primary border border-border hover:border-primary",
    ghost: "bg-transparent text-primary hover:bg-primary/10",
    danger: "bg-danger text-white hover:opacity-90",
    gold: "bg-gold text-[#1A1523] hover:opacity-90",
  };
  return (
    <button className={`${base} ${variants[variant]} ${full ? "w-full" : ""} ${className}`} disabled={disabled || loading} {...rest}>
      {loading ? <Spinner /> : icon ? <i className={`fa-solid ${icon}`} aria-hidden="true" /> : null}
      {children}
    </button>
  );
}

export function Spinner() {
  return <span className="inline-block h-4 w-4 animate-spin rounded-full border-2 border-current border-t-transparent" aria-hidden="true" />;
}

interface CardProps {
  children: ReactNode;
  className?: string;
  glow?: boolean;
}

export function Card({ children, className = "", glow }: CardProps) {
  return (
    <div className={`rounded-card border border-border bg-surface p-5 shadow-card ${glow ? "signature-glow" : ""} ${className}`}>{children}</div>
  );
}

export function SectionTitle({ children, action }: { children: ReactNode; action?: ReactNode }) {
  return (
    <div className="mb-3 flex items-center justify-between">
      <h2 className="text-lg font-bold">{children}</h2>
      {action}
    </div>
  );
}

type Tone = "primary" | "success" | "warning" | "danger" | "info" | "neutral";

const toneClasses: Record<Tone, string> = {
  primary: "bg-primary/10 text-primary",
  success: "bg-success/10 text-success",
  warning: "bg-warning/10 text-warning",
  danger: "bg-danger/10 text-danger",
  info: "bg-info/10 text-info",
  neutral: "bg-muted/10 text-muted",
};

export function Badge({ tone = "neutral", children }: { tone?: Tone; children: ReactNode }) {
  return <span className={`inline-flex items-center rounded-pill px-3 py-1 text-xs font-semibold ${toneClasses[tone]}`}>{children}</span>;
}

const statusTones: Record<string, Tone> = {
  Completed: "success",
  Active: "success",
  Resolved: "success",
  Available: "success",
  Pending: "warning",
  In_Progress: "warning",
  Suspended: "warning",
  Reserved: "warning",
  Failed: "danger",
  Cancelled: "danger",
  Reversed: "info",
  Closed: "neutral",
  Open: "primary",
  Expired: "neutral",
  Deactivated: "neutral",
  Retired: "neutral",
  Assigned: "primary",
};

export function StatusBadge({ status, prefix = "status" }: { status: string; prefix?: string }) {
  const { t } = useTranslation();
  return (
    <Badge tone={statusTones[status] ?? "neutral"}>
      {t(`${prefix}.${status}`, { defaultValue: status })}
    </Badge>
  );
}

export function Skeleton({ className = "" }: { className?: string }) {
  return <div className={`animate-pulse rounded-card bg-muted/15 ${className}`} aria-hidden="true" />;
}

export function ListSkeleton({ rows = 3 }: { rows?: number }) {
  return (
    <div className="space-y-3">
      {Array.from({ length: rows }).map((_, i) => (
        <Skeleton key={i} className="h-20 w-full" />
      ))}
    </div>
  );
}

export function EmptyState({ icon = "fa-inbox", title, hint, action }: { icon?: string; title: string; hint?: string; action?: ReactNode }) {
  return (
    <div className="flex flex-col items-center gap-3 rounded-card border border-dashed border-border bg-surface px-6 py-10 text-center">
      <span className="flex h-14 w-14 items-center justify-center rounded-full bg-primary/10 text-xl text-primary">
        <i className={`fa-solid ${icon}`} aria-hidden="true" />
      </span>
      <p className="font-semibold">{title}</p>
      {hint ? <p className="max-w-sm text-sm text-muted">{hint}</p> : null}
      {action}
    </div>
  );
}

export function ErrorState({ message, onRetry }: { message: string; onRetry?: () => void }) {
  const { t } = useTranslation();
  return (
    <div className="flex flex-col items-center gap-3 rounded-card border border-danger/30 bg-danger/5 px-6 py-10 text-center">
      <span className="flex h-14 w-14 items-center justify-center rounded-full bg-danger/10 text-xl text-danger">
        <i className="fa-solid fa-triangle-exclamation" aria-hidden="true" />
      </span>
      <p className="font-semibold">{message}</p>
      {onRetry ? (
        <Button variant="secondary" icon="fa-rotate-right" onClick={onRetry}>
          {t("common.retry")}
        </Button>
      ) : null}
    </div>
  );
}

export function StaleBadge({ updatedAt }: { updatedAt: number }) {
  const { t } = useTranslation();
  const { language } = useAuth();
  return (
    <Badge tone="warning">
      <i className="fa-solid fa-cloud-arrow-down me-1" aria-hidden="true" /> {t("common.staleData")} · {t("common.lastUpdated")} {formatDateTime(updatedAt, language)}
    </Badge>
  );
}

export function OfflineBanner() {
  const { t } = useTranslation();
  const online = useOnline();
  if (online) return null;
  return (
    <div className="sticky top-0 z-40 flex items-center justify-center gap-2 bg-warning/90 px-4 py-2 text-sm font-semibold text-white">
      <i className="fa-solid fa-wifi" aria-hidden="true" /> {t("common.offlineBanner")}
    </div>
  );
}

export function useOnline(): boolean {
  const [online, setOnline] = useState<boolean>(navigator.onLine);
  useEffect(() => {
    const sync = () => setOnline(navigator.onLine);
    window.addEventListener("online", sync);
    window.addEventListener("offline", sync);
    // Headless shells may not dispatch the events: poll as a safety net.
    const timer = setInterval(sync, 1500);
    return () => {
      window.removeEventListener("online", sync);
      window.removeEventListener("offline", sync);
      clearInterval(timer);
    };
  }, []);
  return online;
}

interface SheetProps {
  open: boolean;
  onClose: () => void;
  title: string;
  children: ReactNode;
}

// Bottom Sheet on mobile, centered modal on large screens (30-design-product.md).
export function Sheet({ open, onClose, title, children }: SheetProps) {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    if (open) window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, onClose]);

  return (
    <AnimatePresence>
      {open ? (
        <div className="fixed inset-0 z-50 flex items-end justify-center md:items-center">
          <motion.div
            className="absolute inset-0 bg-black/40 backdrop-blur-sm"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.15 }}
            onClick={onClose}
          />
          <motion.div
            className="relative z-10 max-h-[92vh] w-full max-w-xl overflow-y-auto rounded-t-card bg-surface p-5 safe-bottom md:rounded-card md:pb-5"
            initial={{ y: 60, opacity: 0 }}
            animate={{ y: 0, opacity: 1 }}
            exit={{ y: 60, opacity: 0 }}
            transition={{ type: "spring", damping: 30, stiffness: 320 }}
            role="dialog"
            aria-modal="true"
            aria-label={title}
            data-testid="sheet"
          >
            <div className="mb-4 flex items-center justify-between">
              <h3 className="text-base font-bold">{title}</h3>
              <button onClick={onClose} className="rounded-pill p-2 hover:bg-muted/10" aria-label="close">
                <i className="fa-solid fa-xmark" aria-hidden="true" />
              </button>
            </div>
            <div className="absolute inset-x-0 top-1.5 mx-auto h-1 w-10 rounded-pill bg-muted/40 md:hidden" aria-hidden="true" />
            {children}
          </motion.div>
        </div>
      ) : null}
    </AnimatePresence>
  );
}

interface InputProps extends InputHTMLAttributes<HTMLInputElement> {
  label: string;
  error?: string;
}

export function Input({ label, error, className = "", ...rest }: InputProps) {
  return (
    <label className="block">
      <span className="mb-1.5 block text-sm font-semibold">{label}</span>
      <input
        className={`w-full rounded-card border border-border bg-surface px-4 py-2.5 text-sm outline-none transition-colors focus:border-primary ${error ? "border-danger" : ""} ${className}`}
        {...rest}
      />
      {error ? <span className="mt-1 block text-xs text-danger">{error}</span> : null}
    </label>
  );
}

interface SelectProps extends SelectHTMLAttributes<HTMLSelectElement> {
  label?: string;
  children: ReactNode;
}

export function Select({ label, children, className = "", ...rest }: SelectProps) {
  return (
    <label className="block">
      {label ? <span className="mb-1.5 block text-sm font-semibold">{label}</span> : null}
      <select className={`w-full rounded-card border border-border bg-surface px-4 py-2.5 text-sm outline-none focus:border-primary ${className}`} {...rest}>
        {children}
      </select>
    </label>
  );
}

export function Table({ head, children }: { head: ReactNode; children: ReactNode }) {
  return (
    <div className="overflow-x-auto rounded-card border border-border">
      <table className="w-full min-w-[36rem] text-start text-sm">
        <thead className="bg-muted/5 text-start">
          <tr className="text-start">{head}</tr>
        </thead>
        <tbody>{children}</tbody>
      </table>
    </div>
  );
}

export function Th({ children, className = "" }: { children: ReactNode; className?: string }) {
  return <th className={`px-4 py-3 text-start font-semibold ${className}`}>{children}</th>;
}

export function Td({ children, className = "", dir }: { children: ReactNode; className?: string; dir?: string }) {
  return (
    <td className={`px-4 py-3 ${className}`} dir={dir}>
      {children}
    </td>
  );
}

export function Money({ piastres, className = "" }: { piastres: number; className?: string }) {
  const { language } = useAuth();
  const text = new Intl.NumberFormat(language === "ar" ? "ar-EG" : "en-EG", { style: "currency", currency: "EGP" }).format(piastres / 100);
  return <span className={`num ${className}`}>{text}</span>;
}

export function Pagination({ page, totalPages, onChange }: { page: number; totalPages: number; onChange: (page: number) => void }) {
  const { t } = useTranslation();
  if (totalPages <= 1) return null;
  return (
    <nav className="flex items-center justify-center gap-3" aria-label="pagination">
      <Button variant="secondary" disabled={page <= 1} onClick={() => onChange(page - 1)} icon="fa-chevron-start">
        {t("common.previous")}
      </Button>
      <span className="num text-sm text-muted">{t("common.page", { page, total: totalPages })}</span>
      <Button variant="secondary" disabled={page >= totalPages} onClick={() => onChange(page + 1)}>
        {t("common.nextPage")}
        <i className="fa-solid fa-chevron-end" aria-hidden="true" />
      </Button>
    </nav>
  );
}
