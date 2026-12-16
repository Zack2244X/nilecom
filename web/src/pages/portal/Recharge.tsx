import { useState } from "react";
import { useNavigate } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { toast } from "react-hot-toast";
import { Button, Card, Input, Sheet } from "../../components/ui";
import { useMyLines, linePhoneNumber } from "./Home";
import { useAuth } from "../../auth/AuthContext";
import { assertOnline } from "../../api/client";

const QUICK_AMOUNTS = [25, 50, 100, 200];

export default function Recharge() {
  const { t } = useTranslation();
  const { language } = useAuth();
  const navigate = useNavigate();
  const linesQuery = useMyLines();
  const lines = linesQuery.data ?? [];
  const [lineId, setLineId] = useState<number | null>(null);
  const [selected, setSelected] = useState<number | null>(null);
  const [customOpen, setCustomOpen] = useState(false);
  const [customValue, setCustomValue] = useState("");

  const line = lines.find((l) => l.Line_ID === lineId) ?? lines[0];
  const amount = selected;

  function goCheckout(value: number) {
    if (!line) return;
    try {
      assertOnline();
    } catch {
      toast.error(t("common.offlinePayments"));
      return;
    }
    navigate("/checkout", { state: { purpose: "Recharge", amount: value, lineId: line.Line_ID } });
  }

  if (linesQuery.isPending) {
    return <div className="h-64 animate-pulse rounded-card bg-muted/15" />;
  }

  return (
    <div className="mx-auto max-w-lg space-y-4" data-testid="recharge">
      <h1 className="text-2xl font-extrabold">{t("recharge.title")}</h1>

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

      <Card>
        <p className="mb-3 text-sm font-semibold">{t("recharge.quickAmounts")}</p>
        <div className="grid grid-cols-2 gap-3" data-testid="quick-amounts">
          {QUICK_AMOUNTS.map((value) => (
            <button
              key={value}
              onClick={() => setSelected(value)}
              className={`num rounded-card border px-4 py-4 text-lg font-extrabold transition-colors ${
                selected === value ? "border-primary bg-primary/10 text-primary" : "border-border hover:border-primary"
              }`}
            >
              {value.toLocaleString(language === "ar" ? "ar-EG" : "en-EG", { numberingSystem: "latn", style: "currency", currency: "EGP" })}
            </button>
          ))}
        </div>
        <button onClick={() => setCustomOpen(true)} className="mt-3 text-sm font-semibold text-primary hover:underline">
          {t("recharge.custom")}
        </button>
        <Button
          full
          className="mt-4"
          disabled={!amount}
          icon="fa-wallet"
          onClick={() => goCheckout(amount!)}
          data-testid="recharge-confirm"
        >
          {t("recharge.confirm")}
        </Button>
      </Card>

      <Sheet open={customOpen} onClose={() => setCustomOpen(false)} title={t("recharge.custom")}>
        <Input
          label={t("recharge.amount")}
          type="number"
          min={1}
          max={10000}
          step={0.01}
          value={customValue}
          onChange={(e) => setCustomValue(e.target.value)}
          dir="ltr"
        />
        <Button
          full
          className="mt-4"
          icon="fa-wallet"
          onClick={() => {
            const value = Number(customValue);
            if (!value || value <= 0 || value > 10000) {
              toast.error(t("recharge.custom"));
              return;
            }
            setCustomOpen(false);
            goCheckout(value);
          }}
        >
          {t("recharge.confirm")}
        </Button>
      </Sheet>
      <span className="hidden">{language}</span>
    </div>
  );
}
