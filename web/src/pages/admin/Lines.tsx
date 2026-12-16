import { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useTranslation } from "react-i18next";
import toast from "react-hot-toast";
import { endpoints } from "../../api/endpoints";
import { Badge, Button, Card, EmptyState, ErrorState, ListSkeleton, SectionTitle, Select, StatusBadge, Table, Td, Th } from "../../components/ui";

export default function AdminLines() {
  const { t } = useTranslation();
  const queryClient = useQueryClient();
  const lines = useQuery({ queryKey: ["admin-lines"], queryFn: endpoints.adminLines });
  const numbers = useQuery({ queryKey: ["admin-numbers"], queryFn: endpoints.adminNumbers });
  const sims = useQuery({ queryKey: ["admin-sims"], queryFn: endpoints.adminSims });
  const [numberPick, setNumberPick] = useState("");
  const [simPick, setSimPick] = useState("");
  const [busy, setBusy] = useState(false);

  if (lines.isError) return <ErrorState message={(lines.error as Error).message} onRetry={() => lines.refetch()} />;
  if (lines.isPending) return <ListSkeleton rows={6} />;

  const availableNumbers = (numbers.data ?? []).filter((n) => n.Number_Status === "Available");
  const availableSims = (sims.data ?? []).filter((s) => s.SIM_Status === "Available");

  async function assign(kind: "number" | "sim", lineId: number, itemId: number) {
    setBusy(true);
    try {
      if (kind === "number") {
        await endpoints.assignNumber(lineId, itemId);
      } else {
        await endpoints.assignSim(lineId, itemId);
      }
      toast.success(t("admin.assign"));
      await queryClient.invalidateQueries({ queryKey: ["admin-lines"] });
      await queryClient.invalidateQueries({ queryKey: ["admin-numbers"] });
      await queryClient.invalidateQueries({ queryKey: ["admin-sims"] });
    } catch (err) {
      toast.error((err as { response?: { data?: { error?: { message?: string } } } }).response?.data?.error?.message ?? (err as Error).message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="space-y-6" data-testid="admin-lines">
      <h1 className="text-2xl font-extrabold">{t("admin.lines")}</h1>

      <Card className="p-0">
        <Table
          head={
            <tr>
              <Th>#</Th>
              <Th>{t("admin.customer")}</Th>
              <Th>{t("nav.inventory")}</Th>
              <Th>{t("transactions.status")}</Th>
              <Th>{t("admin.assignNumber")}</Th>
              <Th>{t("admin.assignSim")}</Th>
            </tr>
          }
        >
          {lines.data.map((line) => {
            const number = line.Number_Assigns[0]?.Number?.Phone_Number;
            const sim = line.SIM_Assigns[0]?.SIM;
            const hasNumber = !!number;
            const hasSim = !!sim;
            return (
              <tr key={line.Line_ID} className="border-t border-border">
                <Td className="num">{line.Line_ID}</Td>
                <Td>{line.Customer.Full_Name}</Td>
                <Td>
                  <span className="num" dir="ltr">
                    {number ?? "-"}
                  </span>
                  <br />
                  <span className="text-xs text-muted num" dir="ltr">
                    {sim?.ICCID ?? "-"}
                  </span>
                </Td>
                <Td>
                  <StatusBadge status={line.Line_Status} />
                </Td>
                <Td>
                  {hasNumber ? (
                    <Badge tone="success">{t("status.Assigned")}</Badge>
                  ) : line.Line_Status === "Active" ? (
                    <div className="flex gap-2">
                      <Select className="!w-36 !py-1.5 text-xs" value={numberPick} onChange={(e) => setNumberPick(e.target.value)} aria-label={t("admin.assignNumber")}>
                        <option value="">-</option>
                        {availableNumbers.map((n) => (
                          <option key={n.Number_ID} value={n.Number_ID}>
                            {n.Phone_Number}
                          </option>
                        ))}
                      </Select>
                      <Button variant="secondary" disabled={!numberPick || busy} onClick={() => assign("number", line.Line_ID, Number(numberPick))}>
                        {t("admin.assign")}
                      </Button>
                    </div>
                  ) : (
                    "-"
                  )}
                </Td>
                <Td>
                  {hasSim ? (
                    <Badge tone="success">{t("status.Active")}</Badge>
                  ) : line.Line_Status === "Active" ? (
                    <div className="flex gap-2">
                      <Select className="!w-36 !py-1.5 text-xs" value={simPick} onChange={(e) => setSimPick(e.target.value)} aria-label={t("admin.assignSim")}>
                        <option value="">-</option>
                        {availableSims.map((s) => (
                          <option key={s.SIM_ID} value={s.SIM_ID}>
                            {s.ICCID.slice(-6)}
                          </option>
                        ))}
                      </Select>
                      <Button variant="secondary" disabled={!simPick || busy} onClick={() => assign("sim", line.Line_ID, Number(simPick))}>
                        {t("admin.assign")}
                      </Button>
                    </div>
                  ) : (
                    "-"
                  )}
                </Td>
              </tr>
            );
          })}
        </Table>
      </Card>

      <section className="grid gap-4 md:grid-cols-2">
        <Card>
          <SectionTitle>{t("admin.assignNumber")}</SectionTitle>
          <p className="text-sm text-muted num">
            {availableNumbers.length} {t("status.Available")} / {(numbers.data ?? []).length}
          </p>
          <div className="mt-3 space-y-1 text-xs num" dir="ltr">
            {availableNumbers.slice(0, 6).map((n) => (
              <p key={n.Number_ID}>{n.Phone_Number}</p>
            ))}
          </div>
        </Card>
        <Card>
          <SectionTitle>SIM</SectionTitle>
          <p className="text-sm text-muted num">
            {availableSims.length} {t("status.Available")} / {(sims.data ?? []).length}
          </p>
          <div className="mt-3 space-y-1 text-xs num" dir="ltr">
            {availableSims.slice(0, 6).map((s) => (
              <p key={s.SIM_ID}>{s.ICCID}</p>
            ))}
          </div>
        </Card>
      </section>
      {(lines.data.length === 0) ? <EmptyState icon="fa-sim-card" title={t("admin.lines")} /> : null}
    </div>
  );
}
