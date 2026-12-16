import { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useTranslation } from "react-i18next";
import toast from "react-hot-toast";
import { endpoints } from "../../api/endpoints";
import { Button, Card, EmptyState, ErrorState, ListSkeleton, Money, Pagination, StatusBadge, Table, Td, Th } from "../../components/ui";
import { formatDateTime } from "../../i18n";
import { useAuth } from "../../auth/AuthContext";

export default function AdminTransactions() {
  const { t } = useTranslation();
  const { language } = useAuth();
  const queryClient = useQueryClient();
  const [page, setPage] = useState(1);
  const query = useQuery({ queryKey: ["admin-transactions", page], queryFn: () => endpoints.adminTransactions({ page, limit: 20 }) });

  if (query.isError) return <ErrorState message={(query.error as Error).message} onRetry={() => query.refetch()} />;

  async function reverse(id: number) {
    try {
      await endpoints.reverseTransaction(id);
      toast.success(t("admin.reversed"));
      await queryClient.invalidateQueries({ queryKey: ["admin-transactions"] });
    } catch (err) {
      toast.error((err as { response?: { data?: { error?: { message?: string } } } }).response?.data?.error?.message ?? (err as Error).message);
    }
  }

  return (
    <div className="space-y-4" data-testid="admin-transactions">
      <h1 className="text-2xl font-extrabold">{t("admin.transactions")}</h1>
      {query.isPending ? (
        <ListSkeleton rows={6} />
      ) : query.data!.data.length === 0 ? (
        <EmptyState icon="fa-money-bill-transfer" title={t("admin.transactions")} />
      ) : (
        <>
          <Card className="p-0">
            <Table
              head={
                <tr>
                  <Th>#</Th>
                  <Th>{t("admin.customer")}</Th>
                  <Th>{t("admin.line")}</Th>
                  <Th>{t("transactions.type.Recharge")}</Th>
                  <Th>{t("transactions.amount")}</Th>
                  <Th>{t("transactions.date")}</Th>
                  <Th>{t("transactions.status")}</Th>
                  <Th>{t("admin.action")}</Th>
                </tr>
              }
            >
              {query.data!.data.map((row) => (
                <tr key={row.Transaction_ID} className="border-t border-border">
                  <Td className="num" dir="ltr">{row.Transaction_ID}</Td>
                  <Td>{row.Line?.Customer?.Full_Name ?? "-"}</Td>
                  <Td className="num" dir="ltr">#{row.Line_ID}</Td>
                  <Td>{t(`transactions.type.${row.Transaction_Type}`)}</Td>
                  <Td className={`num font-bold ${row.Transaction_Type === "Recharge" ? "text-success" : ""}`}>
                    {row.Transaction_Type === "Recharge" ? "+" : "-"}
                    <Money piastres={row.Amount} />
                  </Td>
                  <Td className="num">{formatDateTime(row.Transaction_Datetime, language)}</Td>
                  <Td>
                    <StatusBadge status={row.Transaction_Status} />
                    {row.Failure_Reason ? <span className="block text-xs text-muted" dir="ltr">{row.Failure_Reason}</span> : null}
                  </Td>
                  <Td>
                    {row.Transaction_Status === "Completed" ? (
                      <Button variant="secondary" onClick={() => reverse(row.Transaction_ID)}>
                        {t("admin.reverse")}
                      </Button>
                    ) : (
                      "-"
                    )}
                  </Td>
                </tr>
              ))}
            </Table>
          </Card>
          <Pagination page={query.data!.meta.page} totalPages={query.data!.meta.totalPages} onChange={setPage} />
        </>
      )}
    </div>
  );
}
