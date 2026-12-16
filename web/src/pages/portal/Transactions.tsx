import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { useTranslation } from "react-i18next";
import { endpoints, TransactionView } from "../../api/endpoints";
import { Button, Card, EmptyState, ErrorState, ListSkeleton, Money, Pagination, StatusBadge } from "../../components/ui";
import { formatDateTime } from "../../i18n";
import { useAuth } from "../../auth/AuthContext";

const TYPES = ["all", "Recharge", "Plan_Purchase", "Usage_Debit"] as const;
const STATUSES = ["all", "Completed", "Pending", "Failed", "Reversed"] as const;

export default function Transactions() {
  const { t } = useTranslation();
  const { language } = useAuth();
  const [page, setPage] = useState(1);
  const [type, setType] = useState<(typeof TYPES)[number]>("all");
  const [status, setStatus] = useState<(typeof STATUSES)[number]>("all");
  const [search, setSearch] = useState("");

  const query = useQuery({
    queryKey: ["transactions", page, 20, type, status],
    queryFn: () => endpoints.myTransactions({ page, limit: 20 }),
    staleTime: 10_000,
  });

  const filtered = (query.data?.data ?? []).filter((row) => {
    if (type !== "all" && row.Transaction_Type !== type) return false;
    if (status !== "all" && row.Transaction_Status !== status) return false;
    if (search) {
      const needle = search.toLowerCase();
      return String(row.Transaction_ID).includes(needle) || (row.Recharge_Serial ?? "").toLowerCase().includes(needle);
    }
    return true;
  });

  if (query.isError) return <ErrorState message={(query.error as Error).message} onRetry={() => query.refetch()} />;

  return (
    <div className="space-y-4" data-testid="transactions-page">
      <h1 className="text-2xl font-extrabold">{t("transactions.title")}</h1>

      <div className="flex flex-wrap gap-2" role="group" aria-label={t("common.filter")}>
        {TYPES.map((value) => (
          <button
            key={value}
            onClick={() => {
              setType(value);
              setPage(1);
            }}
            className={`rounded-pill border px-4 py-2 text-xs font-semibold ${type === value ? "border-primary bg-primary/10 text-primary" : "border-border text-muted"}`}
          >
            {value === "all" ? t("common.all") : t(`transactions.type.${value}`)}
          </button>
        ))}
        <span className="mx-1 w-px bg-border" aria-hidden="true" />
        {STATUSES.map((value) => (
          <button
            key={value}
            onClick={() => {
              setStatus(value);
              setPage(1);
            }}
            className={`rounded-pill border px-4 py-2 text-xs font-semibold ${status === value ? "border-primary bg-primary/10 text-primary" : "border-border text-muted"}`}
          >
            {value === "all" ? t("common.all") : t(`status.${value}`)}
          </button>
        ))}
        <input
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder={t("common.search")}
          className="w-40 rounded-pill border border-border bg-surface px-4 py-2 text-xs outline-none focus:border-primary"
          aria-label={t("common.search")}
        />
      </div>

      {query.isPending ? (
        <ListSkeleton rows={5} />
      ) : filtered.length === 0 ? (
        <EmptyState icon="fa-receipt" title={t("transactions.noResults")} hint={t("transactions.noResultsHint")} action={<Button variant="secondary" onClick={() => { setType("all"); setStatus("all"); setSearch(""); }}>{t("common.all")}</Button>} />
      ) : (
        <>
          {/* Cards on mobile */}
          <div className="space-y-2 md:hidden">
            {filtered.map((row) => (
              <TransactionCard key={row.Transaction_ID} row={row} language={language} />
            ))}
          </div>
          {/* Table on larger screens */}
          <div className="hidden overflow-x-auto rounded-card border border-border md:block">
            <table className="w-full min-w-[42rem] text-sm" data-testid="transactions-table">
              <thead className="bg-muted/5">
                <tr>
                  <th className="px-4 py-3 text-start font-semibold">#</th>
                  <th className="px-4 py-3 text-start font-semibold">{t("transactions.type.Recharge")}</th>
                  <th className="px-4 py-3 text-start font-semibold">{t("transactions.amount")}</th>
                  <th className="px-4 py-3 text-start font-semibold">{t("transactions.date")}</th>
                  <th className="px-4 py-3 text-start font-semibold">{t("transactions.serial")}</th>
                  <th className="px-4 py-3 text-start font-semibold">{t("transactions.status")}</th>
                </tr>
              </thead>
              <tbody>
                {filtered.map((row) => (
                  <tr key={row.Transaction_ID} className="border-t border-border">
                    <td className="num px-4 py-3" dir="ltr">{row.Transaction_ID}</td>
                    <td className="px-4 py-3">{t(`transactions.type.${row.Transaction_Type}`)}</td>
                    <td className={`px-4 py-3 num font-bold ${row.Transaction_Type === "Recharge" ? "text-success" : ""}`}>
                      {row.Transaction_Type === "Recharge" ? "+" : "-"}
                      <Money piastres={row.Amount} />
                    </td>
                    <td className="num px-4 py-3">{formatDateTime(row.Transaction_Datetime, language)}</td>
                    <td className="num px-4 py-3" dir="ltr">{row.Recharge_Serial ?? "-"}</td>
                    <td className="px-4 py-3">
                      <StatusBadge status={row.Transaction_Status} />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <Pagination page={query.data!.meta.page} totalPages={query.data!.meta.totalPages} onChange={setPage} />
        </>
      )}
    </div>
  );
}

function TransactionCard({ row, language }: { row: TransactionView; language: "ar" | "en" }) {
  const { t } = useTranslation();
  return (
    <Card className="flex items-center justify-between py-4">
      <div>
        <p className="text-sm font-semibold">{t(`transactions.type.${row.Transaction_Type}`)}</p>
        <p className="text-xs text-muted num">{formatDateTime(row.Transaction_Datetime, language)}</p>
        {row.Recharge_Serial ? (
          <p className="num text-xs text-muted" dir="ltr">{row.Recharge_Serial}</p>
        ) : null}
      </div>
      <div className="text-end">
        <p className={`num font-bold ${row.Transaction_Type === "Recharge" ? "text-success" : ""}`}>
          {row.Transaction_Type === "Recharge" ? "+" : "-"}
          <Money piastres={row.Amount} />
        </p>
        <StatusBadge status={row.Transaction_Status} />
      </div>
    </Card>
  );
}
