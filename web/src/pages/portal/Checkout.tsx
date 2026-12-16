import { useEffect, useMemo, useRef, useState } from "react";
import { Link, useLocation, useSearchParams } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "react-hot-toast";
import { endpoints, PaymentView } from "../../api/endpoints";
import { Button, Card, ErrorState, Money, StatusBadge } from "../../components/ui";
import { useAuth } from "../../auth/AuthContext";

interface CheckoutIntent {
  purpose: "Recharge" | "Plan_Purchase";
  planId?: number;
  amount: number;
  lineId?: number;
}

function useCountdown(expiresAt: string | null): string | null {
  const [remaining, setRemaining] = useState<string | null>(null);
  useEffect(() => {
    if (!expiresAt) {
      setRemaining(null);
      return;
    }
    const target = new Date(expiresAt).getTime();
    const tick = () => {
      const diff = target - Date.now();
      if (diff <= 0) {
        setRemaining("00:00");
        return;
      }
      const minutes = Math.floor(diff / 60_000);
      const seconds = Math.floor((diff % 60_000) / 1000);
      setRemaining(`${String(minutes).padStart(2, "0")}:${String(seconds).padStart(2, "0")}`);
    };
    tick();
    const timer = setInterval(tick, 1000);
    return () => clearInterval(timer);
  }, [expiresAt]);
  return remaining;
}

const TEST_CARDS = [
  { card: "4111 1111 1111 1111", key: "4111111111111111", labelKey: "checkout.cardSuccess", tone: "text-success" },
  { card: "4000 0000 0000 0002", key: "4000000000000002", labelKey: "checkout.cardInsufficient", tone: "text-warning" },
  { card: "4000 0000 0000 9995", key: "4000000000009995", labelKey: "checkout.cardFailure", tone: "text-danger" },
  { card: "4000 0000 0000 3220", key: "4000000000003220", labelKey: "checkout.cardPending", tone: "text-info" },
];

export default function Checkout() {
  const { t } = useTranslation();
  const { language } = useAuth();
  const location = useLocation();
  const [params] = useSearchParams();
  const queryClient = useQueryClient();
  const intent = (location.state as CheckoutIntent | null) ?? null;
  const txnParam = params.get("txn");

  const [paymentId, setPaymentId] = useState<number | null>(intent ? null : txnParam ? Number(txnParam) : null);
  const [card, setCard] = useState("4111 1111 1111 1111");
  const [busy, setBusy] = useState(false);
  const [receipt, setReceipt] = useState<{ status: string; failureReason?: string; subscriptionId?: number } | null>(null);
  const announced = useRef(false);

  // Create the payment once when arriving with an intent.
  useEffect(() => {
    if (!intent || paymentId !== null || announced.current) return;
    announced.current = true;
    (async () => {
      try {
        const payment = await endpoints.createPayment({
          Line_ID: intent.lineId ?? 0,
          Purpose: intent.purpose,
          Amount: intent.amount,
          Plan_ID: intent.planId,
          Payment_Method: "Card",
        });
        setPaymentId(payment.transactionId);
      } catch (err) {
        toast.error((err as Error).message === "OFFLINE" ? t("common.offlinePayments") : t("checkout.failed", { reason: "" }));
        setPaymentId(null);
        announced.current = false;
      }
    })();
  }, [intent, paymentId, t]);

  const paymentQuery = useQuery({
    queryKey: ["payment", paymentId],
    queryFn: () => endpoints.payment(paymentId!),
    enabled: paymentId !== null,
    refetchInterval: receipt ? false : 5000,
  });

  const payment = paymentQuery.data;
  const countdown = useCountdown(payment?.Expires_At ?? null);

  const summary = useMemo(() => {
    if (payment) {
      return { purpose: payment.Transaction_Type as "Recharge" | "Plan_Purchase", amount: payment.Amount };
    }
    if (intent) {
      return { purpose: intent.purpose, amount: Math.round(intent.amount * 100) };
    }
    return null;
  }, [payment, intent]);

  async function pay() {
    if (!paymentId) return;
    setBusy(true);
    try {
      const result = await endpoints.completePayment(paymentId, card.replace(/\s/g, ""));
      setReceipt(result);
      if (result.status === "Completed") {
        toast.success(t("checkout.success"));
        queryClient.invalidateQueries({ queryKey: ["balance"] });
        queryClient.invalidateQueries({ queryKey: ["transactions"] });
        queryClient.invalidateQueries({ queryKey: ["subscriptions"] });
      } else if (result.status === "Failed") {
        toast.error(t("checkout.failed", { reason: result.failureReason }));
      } else {
        toast(t("checkout.pending"), { icon: "⏳" });
      }
    } catch (err) {
      const message = (err as { response?: { data?: { error?: { code?: string; message?: string } } } }).response?.data?.error;
      if (message?.code === "PAYMENT_WINDOW_EXPIRED") {
        toast.error(t("checkout.expired"));
        setReceipt({ status: "Expired" });
      } else if ((err as Error).message === "OFFLINE") {
        toast.error(t("common.offlinePayments"));
      } else {
        toast.error(message?.message ?? t("checkout.failed", { reason: "" }));
      }
    } finally {
      setBusy(false);
    }
  }

  async function cancel() {
    if (!paymentId) return;
    setBusy(true);
    try {
      await endpoints.cancelPayment(paymentId);
      toast(t("checkout.cancelled"), { icon: "✅" });
      setReceipt({ status: "USER_CANCELLED" });
      queryClient.invalidateQueries({ queryKey: ["transactions"] });
    } finally {
      setBusy(false);
    }
  }

  async function settle() {
    if (!paymentId) return;
    setBusy(true);
    try {
      const result = await endpoints.settlePayment(paymentId);
      setReceipt(result);
      toast.success(t("checkout.success"));
      queryClient.invalidateQueries({ queryKey: ["balance"] });
      queryClient.invalidateQueries({ queryKey: ["subscriptions"] });
    } catch (err) {
      toast.error(t("checkout.failed", { reason: (err as { response?: { data?: { error?: { message?: string } } } }).response?.data?.error?.message ?? "" }));
    } finally {
      setBusy(false);
    }
  }

  if (!intent && !txnParam) {
    return (
      <ErrorState message={t("checkout.title")} />
    );
  }

  const status = receipt?.status ?? payment?.Transaction_Status;

  return (
    <div className="mx-auto max-w-lg space-y-4" data-testid="checkout">
      <h1 className="text-2xl font-extrabold">{t("checkout.title")}</h1>

      {status === "Completed" || status === "USER_CANCELLED" || status === "Expired" ? (
        <Card className="text-center" glow={status === "Completed"}>
          <span className={`mx-auto flex h-16 w-16 items-center justify-center rounded-full text-2xl ${status === "Completed" ? "bg-success/10 text-success" : "bg-muted/10 text-muted"}`}>
            <i className={`fa-solid ${status === "Completed" ? "fa-circle-check" : "fa-circle-xmark"}`} aria-hidden="true" />
          </span>
          <h2 className="mt-3 text-lg font-extrabold">
            {status === "Completed" ? t("checkout.success") : status === "Expired" ? t("checkout.expired") : t("checkout.cancelled")}
          </h2>
          <dl className="mt-4 space-y-1 rounded-card bg-muted/5 p-4 text-sm" data-testid="receipt">
            <div className="flex justify-between">
              <dt className="text-muted">{t("checkout.transactionId")}</dt>
              <dd className="num" dir="ltr">{paymentId}</dd>
            </div>
            <div className="flex justify-between">
              <dt className="text-muted">{t("recharge.serial")}</dt>
              <dd className="num" dir="ltr">{payment?.Payment_Reference ?? "-"}</dd>
            </div>
            <div className="flex justify-between">
              <dt className="text-muted">{t("transactions.amount")}</dt>
              <dd className="num">{payment ? <Money piastres={payment.Amount} /> : "-"}</dd>
            </div>
            {receipt?.subscriptionId ? (
              <div className="flex justify-between">
                <dt className="text-muted">{t("nav.plans")}</dt>
                <dd className="num" dir="ltr">#{receipt.subscriptionId}</dd>
              </div>
            ) : null}
          </dl>
          <Link to="/" className="mt-4 inline-block">
            <Button full icon="fa-house">
              {t("checkout.backHome")}
            </Button>
          </Link>
        </Card>
      ) : (
        <>
          <Card>
            <div className="flex items-center justify-between">
              <h2 className="font-bold">{t("checkout.summary")}</h2>
              <StatusBadge status={payment?.Transaction_Status ?? "Pending"} />
            </div>
            <div className="mt-3 flex items-center justify-between text-sm">
              <span className="text-muted">{t(`checkout.purpose_${summary?.purpose ?? "recharge"}`)}</span>
              <span className="num text-lg font-extrabold">{summary ? <Money piastres={summary.amount} /> : "-"}</span>
            </div>
            <div className="mt-3 flex items-center justify-between rounded-card bg-warning/10 px-3 py-2 text-xs text-warning">
              <span>
                <i className="fa-solid fa-flask me-1" aria-hidden="true" /> {t("checkout.sandboxBadge")}
              </span>
              <span className="num font-bold" data-testid="countdown">
                {t("checkout.expiresIn", { time: countdown ?? "--:--" })}
              </span>
            </div>
            {payment?.Transaction_Status === "Failed" ? (
              <p className="mt-3 rounded-card bg-danger/10 px-3 py-2 text-sm text-danger" data-testid="payment-failed">
                {t("checkout.failed", { reason: payment.Failure_Reason ?? "" })}
              </p>
            ) : null}
          </Card>

          <Card>
            <label className="block text-sm font-semibold" htmlFor="card-input">
              {t("checkout.card")}
            </label>
            <input
              id="card-input"
              dir="ltr"
              value={card}
              onChange={(e) => setCard(e.target.value)}
              className="num mt-1.5 w-full rounded-card border border-border bg-surface px-4 py-2.5 text-sm outline-none focus:border-primary"
              inputMode="numeric"
            />
            <p className="mt-3 text-xs font-semibold text-muted">{t("checkout.testCards")}:</p>
            <div className="mt-2 grid grid-cols-2 gap-2">
              {TEST_CARDS.map((c) => (
                <button
                  key={c.key}
                  onClick={() => setCard(c.card)}
                  className={`rounded-card border border-border px-3 py-2 text-start text-xs num hover:border-primary ${c.tone}`}
                  dir="ltr"
                >
                  {c.card}
                  <br />
                  <span className="font-sans">{t(c.labelKey)}</span>
                </button>
              ))}
            </div>
            <div className="mt-4 flex gap-2">
              <Button full loading={busy} onClick={pay} icon="fa-lock" data-testid="pay-button">
                {t("checkout.pay")}
              </Button>
              <Button variant="secondary" onClick={cancel} disabled={busy}>
                {t("checkout.cancelPayment")}
              </Button>
            </div>
            {payment?.Transaction_Status === "Pending" ? (
              <Button variant="ghost" full className="mt-2" onClick={settle} disabled={busy}>
                {t("checkout.cardPending")} · settle
              </Button>
            ) : null}
          </Card>
        </>
      )}
      <span className="hidden">{language}</span>
    </div>
  );
}

export type { PaymentView };
