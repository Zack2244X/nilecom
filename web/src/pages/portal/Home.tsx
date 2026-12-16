import { useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { useQuery } from "@tanstack/react-query";
import { motion } from "framer-motion";
import { endpoints, LineView, BalanceView, SubscriptionView } from "../../api/endpoints";
import { useAuth } from "../../auth/AuthContext";
import { Button, Card, ErrorState, ListSkeleton, Money, SectionTitle, StatusBadge, EmptyState } from "../../components/ui";
import { formatDate } from "../../i18n";

export function useMyLines() {
  return useQuery({ queryKey: ["lines"], queryFn: endpoints.myLines, staleTime: 15_000 });
}

export function useBalance(lineId: number | null) {
  return useQuery({
    queryKey: ["balance", lineId],
    queryFn: () => endpoints.balance(lineId!),
    enabled: lineId !== null,
    staleTime: 10_000,
  });
}

export function useActiveSubscriptions() {
  return useQuery({ queryKey: ["subscriptions", 1, 100], queryFn: () => endpoints.mySubscriptions({ page: 1, limit: 100 }), staleTime: 15_000 });
}

export function useMyTransactions(limit: number) {
  return useQuery({ queryKey: ["transactions", 1, limit], queryFn: () => endpoints.myTransactions({ page: 1, limit }), staleTime: 10_000 });
}

export function linePhoneNumber(line: LineView): string {
  return line.Number_Assigns[0]?.Number?.Phone_Number ?? `#${line.Line_ID}`;
}

export function activeSubscriptionFor(line: LineView, subs: SubscriptionView[] | undefined): SubscriptionView | undefined {
  if (!subs) return undefined;
  return subs.find((s) => s.Line_ID === line.Line_ID && s.Subscription_Status === "Active");
}

function UsageRing({ used, included }: { used: number; included: number }) {
  const ratio = included > 0 ? Math.min(1, used / included) : 0;
  const size = 120;
  const stroke = 10;
  const radius = (size - stroke) / 2;
  const circumference = 2 * Math.PI * radius;
  const offset = circumference * (1 - ratio);
  return (
    <svg width={size} height={size} role="img" aria-label={`${Math.round(ratio * 100)}%`} className="shrink-0 -rotate-90">
      <circle cx={size / 2} cy={size / 2} r={radius} fill="none" stroke="rgba(var(--primary-rgb), 0.15)" strokeWidth={stroke} />
      <motion.circle
        cx={size / 2}
        cy={size / 2}
        r={radius}
        fill="none"
        stroke="var(--primary)"
        strokeWidth={stroke}
        strokeLinecap="round"
        strokeDasharray={circumference}
        initial={{ strokeDashoffset: circumference }}
        animate={{ strokeDashoffset: offset }}
        transition={{ duration: 0.6 }}
      />
      <text x="50%" y="50%" dominantBaseline="central" textAnchor="middle" className="rotate-90 fill-current text-sm font-bold" style={{ transformOrigin: "center" }}>
        {Math.round(ratio * 100)}%
      </text>
    </svg>
  );
}

export default function Home() {
  const { t, i18n } = useTranslation();
  const { profile, language } = useAuth();
  const linesQuery = useMyLines();
  const subsQuery = useActiveSubscriptions();
  const recentQuery = useMyTransactions(3);
  const [selectedLineId, setSelectedLineId] = useState<number | null>(null);

  const lines = linesQuery.data ?? [];
  const selectedLine = useMemo(() => lines.find((l) => l.Line_ID === selectedLineId) ?? lines[0], [lines, selectedLineId]);
  const balanceQuery = useBalance(selectedLine?.Line_ID ?? null);
  const subscription = selectedLine ? activeSubscriptionFor(selectedLine, subsQuery.data?.data) : undefined;

  if (linesQuery.isError) {
    return <ErrorState message={(linesQuery.error as Error).message} onRetry={() => linesQuery.refetch()} />;
  }
  if (linesQuery.isPending || !selectedLine) {
    return (
      <div className="space-y-4">
        <ListSkeleton rows={4} />
      </div>
    );
  }

  const allowance = subscription?.Allowance_Status[0];
  const dir = i18n.dir();

  return (
    <div className="space-y-6">
      {/* Line selector */}
      <div className="flex flex-wrap items-center gap-2">
        <span className="text-sm font-semibold text-muted">{t("home.lineSelector")}:</span>
        {lines.map((line) => (
          <button
            key={line.Line_ID}
            onClick={() => setSelectedLineId(line.Line_ID)}
            className={`num rounded-pill border px-4 py-2 text-sm font-semibold transition-colors ${
              selectedLine?.Line_ID === line.Line_ID ? "border-primary bg-primary/10 text-primary" : "border-border text-muted hover:border-primary"
            }`}
            dir="ltr"
          >
            {linePhoneNumber(line)}
          </button>
        ))}
      </div>

      {/* Signature balance card: the only allowed glow element */}
      <motion.div
        initial={{ opacity: 0, y: 10 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.3 }}
        className="hero-mesh relative overflow-hidden rounded-card p-6 text-white signature-glow"
        data-testid="balance-card"
      >
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <p className="text-sm text-white/70">{t("home.balanceTitle")}</p>
            {balanceQuery.isPending ? (
              <div className="mt-2 h-10 w-40 animate-pulse rounded-lg bg-white/20" />
            ) : (
              <p className="mt-1 text-4xl font-extrabold num" data-testid="balance-value">
                {balanceQuery.data ? <Money piastres={balanceQuery.data.balance} /> : "-"}
              </p>
            )}
            <p className="mt-2 text-sm text-white/80 num" dir="ltr">
              {t("home.balanceOfLine", { number: linePhoneNumber(selectedLine) })}
            </p>
          </div>
          <div className="text-end">
            <StatusBadge status={selectedLine.Line_Status} />
            <p className="mt-2 text-xs text-white/60">
              {t("common.lastUpdated")}: {balanceQuery.dataUpdatedAt ? formatDate(balanceQuery.dataUpdatedAt, language) : "-"}
            </p>
            {balanceQuery.isStale && balanceQuery.dataUpdatedAt ? (
              <button onClick={() => balanceQuery.refetch()} className="mt-1 text-xs underline text-white/80">
                {t("common.refresh")}
              </button>
            ) : null}
          </div>
        </div>
      </motion.div>

      {/* Usage ring + human sentence */}
      <Card>
        <SectionTitle>{t("home.usageRing")}</SectionTitle>
        {subscription && allowance ? (
          <div className="flex flex-wrap items-center gap-6">
            <UsageRing used={allowance.usedUnits} included={allowance.includedUnits} />
            <p className="max-w-md text-sm leading-7">
              {t("home.usageSentence", {
                used: formatNumberSafe(allowance.usedUnits, language),
                included: formatNumberSafe(allowance.includedUnits, language),
                remaining: formatNumberSafe(allowance.remainingUnits, language),
                unit: allowance.unitLabel,
                date: formatDate(subscription.End_Date, language),
              })}
            </p>
          </div>
        ) : (
          <div className="flex flex-wrap items-center justify-between gap-4">
            <p className="text-sm text-muted">{t("home.noActivePlan")}</p>
            <Link to="/plans">
              <Button variant="secondary" icon="fa-sim-card">
                {t("home.buyPlan")}
              </Button>
            </Link>
          </div>
        )}
      </Card>

      {/* Quick actions */}
      <div>
        <SectionTitle>{t("home.quickActions")}</SectionTitle>
        <div className="grid grid-cols-3 gap-3">
          <Link to="/recharge" data-testid="quick-recharge">
            <Card className="flex flex-col items-center gap-2 py-6 text-center transition-transform hover:-translate-y-0.5">
              <span className="flex h-11 w-11 items-center justify-center rounded-full bg-primary/10 text-primary">
                <i className="fa-solid fa-wallet" aria-hidden="true" />
              </span>
              <span className="text-sm font-semibold">{t("home.recharge")}</span>
            </Card>
          </Link>
          <Link to="/plans" data-testid="quick-plans">
            <Card className="flex flex-col items-center gap-2 py-6 text-center transition-transform hover:-translate-y-0.5">
              <span className="flex h-11 w-11 items-center justify-center rounded-full bg-primary/10 text-primary">
                <i className="fa-solid fa-sim-card" aria-hidden="true" />
              </span>
              <span className="text-sm font-semibold">{t("home.buyPlan")}</span>
            </Card>
          </Link>
          <Link to="/tickets" data-testid="quick-ticket">
            <Card className="flex flex-col items-center gap-2 py-6 text-center transition-transform hover:-translate-y-0.5">
              <span className="flex h-11 w-11 items-center justify-center rounded-full bg-primary/10 text-primary">
                <i className="fa-solid fa-headset" aria-hidden="true" />
              </span>
              <span className="text-sm font-semibold">{t("home.openTicket")}</span>
            </Card>
          </Link>
        </div>
      </div>

      {/* Recent transactions */}
      <div>
        <SectionTitle
          action={
            <Link to="/transactions" className="text-sm font-semibold text-primary hover:underline">
              {t("home.viewAll")}
            </Link>
          }
        >
          {t("home.recentTransactions")}
        </SectionTitle>
        {recentQuery.isPending ? (
          <ListSkeleton rows={3} />
        ) : (recentQuery.data?.data.length ?? 0) === 0 ? (
          <EmptyState icon="fa-receipt" title={t("transactions.noResults")} hint={t("transactions.noResultsHint")} />
        ) : (
          <div className="space-y-2">
            {recentQuery.data!.data.map((txn) => (
              <Card key={txn.Transaction_ID} className="flex items-center justify-between py-4">
                <div className="flex items-center gap-3">
                  <span
                    className={`flex h-9 w-9 items-center justify-center rounded-full ${
                      txn.Transaction_Type === "Recharge" ? "bg-success/10 text-success" : txn.Transaction_Type === "Plan_Purchase" ? "bg-primary/10 text-primary" : "bg-warning/10 text-warning"
                    }`}
                    aria-hidden="true"
                  >
                    <i className={`fa-solid ${txn.Transaction_Type === "Recharge" ? "fa-arrow-down" : txn.Transaction_Type === "Plan_Purchase" ? "fa-sim-card" : "fa-minus"}`} />
                  </span>
                  <div>
                    <p className="text-sm font-semibold">{t(`transactions.type.${txn.Transaction_Type}`)}</p>
                    <p className="text-xs text-muted num">{formatDate(txn.Transaction_Datetime, language)}</p>
                  </div>
                </div>
                <div className="text-end" dir={dir}>
                  <p className={`num font-bold ${txn.Transaction_Type === "Recharge" ? "text-success" : "text-text"}`}>
                    {txn.Transaction_Type === "Recharge" ? "+" : "-"}
                    <Money piastres={txn.Amount} />
                  </p>
                  <StatusBadge status={txn.Transaction_Status} />
                </div>
              </Card>
            ))}
          </div>
        )}
      </div>
      <span className="hidden">{profile?.name}</span>
    </div>
  );
}

export function formatNumberSafe(value: number, language: string): string {
  return new Intl.NumberFormat(language === "ar" ? "ar-EG" : "en-EG", { numberingSystem: "latn" }).format(value);
}

export type { BalanceView };
