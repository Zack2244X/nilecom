import { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useTranslation } from "react-i18next";
import toast from "react-hot-toast";
import { endpoints } from "../../api/endpoints";
import { Badge, Button, Card, EmptyState, ErrorState, Input, ListSkeleton, Sheet, Table, Td, Th } from "../../components/ui";

export default function AdminPlans() {
  const { t } = useTranslation();
  const queryClient = useQueryClient();
  const plans = useQuery({ queryKey: ["admin-plans"], queryFn: endpoints.adminPlans });
  const [priceTarget, setPriceTarget] = useState<number | null>(null);
  const [newPrice, setNewPrice] = useState("");
  const [createOpen, setCreateOpen] = useState(false);
  const [form, setForm] = useState({ Plan_Name: "", Plan_Type: "Voice", Plan_Price: "", Validity_Days: "30", Service_Type_ID: "1", Included_Units: "", Extra_Unit_Price: "" });
  const [busy, setBusy] = useState(false);

  if (plans.isError) return <ErrorState message={(plans.error as Error).message} onRetry={() => plans.refetch()} />;
  if (plans.isPending) return <ListSkeleton rows={5} />;

  async function submitPriceChange() {
    if (!priceTarget) return;
    setBusy(true);
    try {
      await endpoints.priceChange(priceTarget, Number(newPrice));
      toast.success(t("admin.reversed"));
      setPriceTarget(null);
      await queryClient.invalidateQueries({ queryKey: ["admin-plans"] });
      await queryClient.invalidateQueries({ queryKey: ["plans"] });
    } catch (err) {
      toast.error((err as { response?: { data?: { error?: { message?: string } } } }).response?.data?.error?.message ?? (err as Error).message);
    } finally {
      setBusy(false);
    }
  }

  async function submitCreate() {
    setBusy(true);
    try {
      await endpoints.createPlan({
        Plan_Name: form.Plan_Name,
        Plan_Type: form.Plan_Type,
        Plan_Price: Number(form.Plan_Price),
        Validity_Days: Number(form.Validity_Days),
        Allowances: [
          {
            Service_Type_ID: Number(form.Service_Type_ID),
            Included_Units: Number(form.Included_Units),
            Extra_Unit_Price: Number(form.Extra_Unit_Price),
          },
        ],
      });
      toast.success(t("admin.createPlan"));
      setCreateOpen(false);
      await queryClient.invalidateQueries({ queryKey: ["admin-plans"] });
    } catch (err) {
      toast.error((err as { response?: { data?: { error?: { message?: string } } } }).response?.data?.error?.message ?? (err as Error).message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="space-y-4" data-testid="admin-plans">
      <div className="flex items-center justify-between">
        <h1 className="text-2xl font-extrabold">{t("admin.plans")}</h1>
        <Button icon="fa-plus" onClick={() => setCreateOpen(true)}>
          {t("admin.createPlan")}
        </Button>
      </div>
      <p className="rounded-card bg-gold/10 px-4 py-2 text-xs text-warning">
        <i className="fa-solid fa-lock me-1" aria-hidden="true" /> {t("admin.priceChangeNote")}
      </p>

      {plans.data.length === 0 ? (
        <EmptyState icon="fa-box" title={t("admin.plans")} />
      ) : (
        <Card className="p-0">
          <Table
            head={
              <tr>
                <Th>#</Th>
                <Th>{t("admin.planName")}</Th>
                <Th>{t("admin.planType")}</Th>
                <Th>{t("admin.price")}</Th>
                <Th>{t("admin.validity")}</Th>
                <Th>{t("transactions.status")}</Th>
                <Th>{t("admin.priceChange")}</Th>
              </tr>
            }
          >
            {plans.data.map((plan) => (
              <tr key={plan.Plan_ID} className="border-t border-border">
                <Td className="num">{plan.Plan_ID}</Td>
                <Td className="font-semibold">
                  {plan.Plan_Name}
                  {!plan.Is_Active ? (
                    <Badge>
                      <i className="fa-solid fa-box-archive me-1" aria-hidden="true" />
                      {t("plans.legacy")}
                    </Badge>
                  ) : null}
                </Td>
                <Td>{plan.Plan_Type}</Td>
                <Td className="num">{(plan.Plan_Price / 100).toFixed(2)} {t("common.egp")}</Td>
                <Td className="num">{plan.Validity_Days}</Td>
                <Td>{plan.Is_Active ? <Badge tone="success">{t("status.Active")}</Badge> : <Badge tone="neutral">{t("plans.legacy")}</Badge>}</Td>
                <Td>
                  {plan.Is_Active ? (
                    <Button
                      variant="secondary"
                      onClick={() => {
                        setPriceTarget(plan.Plan_ID);
                        setNewPrice((plan.Plan_Price / 100).toFixed(2));
                      }}
                    >
                      {t("admin.priceChange")}
                    </Button>
                  ) : (
                    "-"
                  )}
                </Td>
              </tr>
            ))}
          </Table>
        </Card>
      )}

      <Sheet open={priceTarget !== null} onClose={() => setPriceTarget(null)} title={t("admin.priceChange")}>
        <Input label={t("admin.newPrice")} type="number" step={0.01} min={0} value={newPrice} onChange={(e) => setNewPrice(e.target.value)} dir="ltr" />
        <Button full className="mt-4" loading={busy} onClick={submitPriceChange} data-testid="confirm-price-change">
          {t("common.confirm")}
        </Button>
      </Sheet>

      <Sheet open={createOpen} onClose={() => setCreateOpen(false)} title={t("admin.createPlan")}>
        <div className="space-y-3">
          <Input label={t("admin.planName")} value={form.Plan_Name} onChange={(e) => setForm({ ...form, Plan_Name: e.target.value })} />
          <div className="grid grid-cols-2 gap-3">
            <label className="block">
              <span className="mb-1.5 block text-sm font-semibold">{t("admin.planType")}</span>
              <select value={form.Plan_Type} onChange={(e) => setForm({ ...form, Plan_Type: e.target.value })} className="w-full rounded-card border border-border bg-surface px-4 py-2.5 text-sm">
                <option value="Voice">Voice</option>
                <option value="Data">Data</option>
                <option value="Bundle">Bundle</option>
              </select>
            </label>
            <Input label={t("admin.price")} type="number" step={0.01} value={form.Plan_Price} onChange={(e) => setForm({ ...form, Plan_Price: e.target.value })} dir="ltr" />
            <Input label={t("admin.validity")} type="number" value={form.Validity_Days} onChange={(e) => setForm({ ...form, Validity_Days: e.target.value })} dir="ltr" />
            <Input label="Service_Type_ID" type="number" value={form.Service_Type_ID} onChange={(e) => setForm({ ...form, Service_Type_ID: e.target.value })} dir="ltr" />
            <Input label="Included Units" type="number" value={form.Included_Units} onChange={(e) => setForm({ ...form, Included_Units: e.target.value })} dir="ltr" />
            <Input label="Extra Unit Price (EGP)" type="number" step={0.0001} value={form.Extra_Unit_Price} onChange={(e) => setForm({ ...form, Extra_Unit_Price: e.target.value })} dir="ltr" />
          </div>
          <Button
            full
            loading={busy}
            onClick={submitCreate}
            disabled={!form.Plan_Name || !form.Plan_Price || !form.Included_Units || !form.Extra_Unit_Price}
          >
            {t("common.confirm")}
          </Button>
        </div>
      </Sheet>
    </div>
  );
}
