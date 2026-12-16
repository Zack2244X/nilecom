import { useMemo, useState } from "react";
import { useNavigate } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { useQuery } from "@tanstack/react-query";
import { endpoints, PlanView } from "../../api/endpoints";
import { Button, Card, ErrorState, EmptyState, SectionTitle, Badge } from "../../components/ui";
import { useMyLines, linePhoneNumber, activeSubscriptionFor, useActiveSubscriptions, formatNumberSafe } from "./Home";
import { useAuth } from "../../auth/AuthContext";
import { assertOnline } from "../../api/client";
import toast from "react-hot-toast";

function planAllowanceSummary(plan: PlanView): { label: string; units: number; unit: string; extra: number }[] {
  return plan.Allowances.map((a) => ({
    label: a.Service_Type.Service_Name,
    units: a.Included_Units / 1000,
    unit: a.Service_Type.Unit_Label,
    extra: a.Extra_Unit_Price / 10000,
  }));
}

function suggestionReason(plan: PlanView, usedUnits: number, unitLabel: string): string | null {
  const main = plan.Allowances[0];
  if (!main || usedUnits <= 0) return null;
  const included = main.Included_Units / 1000;
  const closeness = Math.abs(included - usedUnits) / Math.max(included, usedUnits);
  if (closeness <= 0.35) {
    return `${usedUnits.toFixed(0)}|${included}|${unitLabel}`;
  }
  return null;
}

export default function Plans() {
  const { t } = useTranslation();
  const { language } = useAuth();
  const navigate = useNavigate();
  const plansQuery = useQuery({ queryKey: ["plans"], queryFn: endpoints.plans, staleTime: 60_000 });
  const linesQuery = useMyLines();
  const subsQuery = useActiveSubscriptions();
  const [lineId, setLineId] = useState<number | null>(null);

  const lines = linesQuery.data ?? [];
  const line = lines.find((l) => l.Line_ID === lineId) ?? lines[0];
  const currentSubscription = line ? activeSubscriptionFor(line, subsQuery.data?.data) : undefined;
  const currentPlan = currentSubscription?.Plan;

  const plans = plansQuery.data ?? [];
  const activePlans = plans.filter((p) => p.Is_Active);
  const usageUnits = currentSubscription?.Allowance_Status[0]?.usedUnits ?? 0;
  const usageUnit = currentSubscription?.Allowance_Status[0]?.unitLabel ?? "unit";

  const sorted = useMemo(() => {
    const withScore = activePlans.map((p) => {
      const main = p.Allowances[0];
      const included = main ? main.Included_Units / 1000 : 0;
      const closeness = usageUnits > 0 && main ? Math.abs(included - usageUnits) / Math.max(included, usageUnits) : 1;
      return { plan: p, closeness };
    });
    return withScore.sort((a, b) => a.closeness - b.closeness).map((s) => s.plan);
  }, [activePlans, usageUnits]);

  if (plansQuery.isError) return <ErrorState message={(plansQuery.error as Error).message} onRetry={() => plansQuery.refetch()} />;
  if (plansQuery.isPending) return <div className="space-y-4">{[1, 2, 3].map((i) => <div key={i} className="h-40 animate-pulse rounded-card bg-muted/15" />)}</div>;

  function startCheckout(plan: PlanView) {
    try {
      assertOnline();
    } catch {
      toast.error(t("common.offlinePayments"));
      return;
    }
    navigate("/checkout", { state: { purpose: "Plan_Purchase", planId: plan.Plan_ID, amount: plan.Plan_Price / 100, lineId: line?.Line_ID } });
  }

  return (
    <div className="space-y-6" data-testid="plans-store">
      <div className="flex flex-wrap items-center gap-2">
        <span className="text-sm font-semibold text-muted">{t("plans.chooseLine")}:</span>
        {lines.map((l) => (
          <button
            key={l.Line_ID}
            onClick={() => setLineId(l.Line_ID)}
            className={`num rounded-pill border px-4 py-2 text-sm font-semibold ${line?.Line_ID === l.Line_ID ? "border-primary bg-primary/10 text-primary" : "border-border text-muted"}`}
            dir="ltr"
          >
            {linePhoneNumber(l)}
          </button>
        ))}
      </div>

      {currentPlan ? (
        <Card className="border-primary/40" glow>
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <p className="text-sm text-muted">{t("plans.currentPlan")} · {t("plans.currentPlanOn", { number: linePhoneNumber(line!) })}</p>
              <h3 className="mt-1 text-xl font-extrabold">{currentPlan.Plan_Name}</h3>
            </div>
            <Badge tone="success">{t("status.Active")}</Badge>
          </div>
          {currentSubscription!.Allowance_Status.map((a) => (
            <p key={a.serviceTypeId} className="mt-2 text-sm text-muted">
              {t("home.usageSentence", {
                used: formatNumberSafe(a.usedUnits, language),
                included: formatNumberSafe(a.includedUnits, language),
                remaining: formatNumberSafe(a.remainingUnits, language),
                unit: a.unitLabel,
                date: formatDateSafe(currentSubscription!.End_Date, language),
              })}
            </p>
          ))}
        </Card>
      ) : null}

      <SectionTitle>{t("plans.title")}</SectionTitle>
      {sorted.length === 0 ? (
        <EmptyState icon="fa-sim-card" title={t("plans.title")} />
      ) : (
        <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
          {sorted.map((plan, idx) => {
            const reason = idx === 0 && usageUnits > 0 ? suggestionReason(plan, usageUnits, usageUnit) : null;
            const allowances = planAllowanceSummary(plan);
            const isCurrent = currentPlan?.Plan_ID === plan.Plan_ID;
            return (
              <Card key={plan.Plan_ID} className={`flex flex-col ${idx === 0 && reason ? "border-primary/50" : ""}`} glow={idx === 0 && !!reason}>
                <div className="flex items-start justify-between">
                  <div>
                    <h3 className="text-lg font-extrabold">{plan.Plan_Name}</h3>
                    <p className="text-xs text-muted">{t(`plans.${plan.Plan_Type.toLowerCase()}`, { defaultValue: plan.Plan_Type })}</p>
                  </div>
                  <div className="text-end">
                    <p className="text-2xl font-extrabold num text-primary">
                      {(plan.Plan_Price / 100).toLocaleString(language === "ar" ? "ar-EG" : "en-EG", { style: "currency", currency: "EGP" })}
                    </p>
                    <p className="text-xs text-muted">{t("plans.validity", { days: plan.Validity_Days })}</p>
                  </div>
                </div>
                <ul className="my-4 flex-1 space-y-1.5 text-sm">
                  {allowances.map((a) => (
                    <li key={a.label} className="flex items-center justify-between gap-2">
                      <span>
                        <i className="fa-solid fa-check me-2 text-success" aria-hidden="true" />
                        {formatNumberSafe(a.units, language)} {a.unit} — {a.label}
                      </span>
                      <span className="num text-xs text-muted">
                        {t("plans.extra")}: {a.extra.toFixed(4)} {t("common.egp")}/{a.unit}
                      </span>
                    </li>
                  ))}
                </ul>
                {reason ? (
                  <p className="mb-3 rounded-card bg-gold/10 px-3 py-2 text-xs text-warning" data-testid="suggest-reason">
                    <i className="fa-solid fa-wand-magic-sparkles me-1" aria-hidden="true" />
                    {t("plans.suggestReason", { used: formatNumberSafe(usageUnits, language), included: formatNumberSafe(Number(reason.split("|")[1]), language), unit: reason.split("|")[2] })}
                  </p>
                ) : null}
                <Button full disabled={isCurrent} onClick={() => startCheckout(plan)} icon="fa-cart-shopping">
                  {isCurrent ? t("plans.currentPlan") : t("plans.buy")}
                </Button>
              </Card>
            );
          })}
        </div>
      )}
    </div>
  );
}

function formatDateSafe(value: string, language: string): string {
  return new Intl.DateTimeFormat(language === "ar" ? "ar-EG" : "en-GB", { timeZone: "Africa/Cairo", dateStyle: "medium", numberingSystem: "latn" }).format(new Date(value));
}
