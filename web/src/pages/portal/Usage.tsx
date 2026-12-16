import { useQuery } from "@tanstack/react-query";
import { useTranslation } from "react-i18next";
import { endpoints } from "../../api/endpoints";
import { Card, ErrorState, ListSkeleton, SectionTitle, Badge, EmptyState } from "../../components/ui";
import { useMyLines } from "./Home";
import { formatDateTime } from "../../i18n";
import { useAuth } from "../../auth/AuthContext";

export default function Usage() {
  const { t } = useTranslation();
  const { language } = useAuth();
  const linesQuery = useMyLines();
  const summaryQuery = useQuery({ queryKey: ["usage-summary"], queryFn: endpoints.usageSummary, staleTime: 60_000 });
  const recordsQuery = useQuery({ queryKey: ["usage", 1, 20], queryFn: () => endpoints.myUsage({ page: 1, limit: 20 }), staleTime: 30_000 });

  if (summaryQuery.isError) return <ErrorState message={(summaryQuery.error as Error).message} onRetry={() => summaryQuery.refetch()} />;
  if (summaryQuery.isPending || linesQuery.isPending) return <ListSkeleton rows={4} />;

  const summary = summaryQuery.data ?? [];
  const topService = summary.sort((a, b) => b.totalUnits - a.totalUnits)[0];
  const records = recordsQuery.data?.data ?? [];

  return (
    <div className="space-y-6" data-testid="usage-page">
      <h1 className="text-2xl font-extrabold">{t("usage.title")}</h1>

      <Card className="hero-mesh text-white">
        <p className="text-sm leading-7" data-testid="usage-sentence">
          <i className="fa-solid fa-chart-simple me-2" aria-hidden="true" />
          {topService
            ? t("usage.monthSentence", { total: topService.totalUnits.toFixed(0), unit: topService.unitLabel, service: topService.serviceName })
            : t("usage.noRecords")}
        </p>
        <div className="mt-4 grid grid-cols-3 gap-3">
          {summary.map((s) => (
            <div key={s.serviceTypeId} className="rounded-card bg-white/10 px-3 py-2 text-center">
              <p className="text-lg font-extrabold num">{s.totalUnits.toFixed(0)}</p>
              <p className="text-xs text-white/70">{s.serviceName}</p>
            </div>
          ))}
        </div>
      </Card>

      <SectionTitle>{t("usage.records")}</SectionTitle>
      {recordsQuery.isPending ? (
        <ListSkeleton rows={4} />
      ) : records.length === 0 ? (
        <EmptyState icon="fa-chart-simple" title={t("usage.noRecords")} />
      ) : (
        <div className="space-y-2">
          {records.map((row) => {
            const debit = row.Charges[0]?.Transaction?.Amount;
            return (
              <Card key={row.Usage_ID} className="flex flex-wrap items-center justify-between gap-2 py-4">
                <div>
                  <p className="text-sm font-semibold">
                    {row.Service_Type.Service_Name}: <span className="num">{(row.Consumed_Units / 1000).toFixed(2)}</span> {row.Service_Type.Unit_Label}
                    {row.Network_Type ? <span className="ms-2 text-xs text-muted">({row.Network_Type})</span> : null}
                  </p>
                  <p className="mt-0.5 text-xs text-muted num">
                    {linePhoneNumberSafe(linesQuery.data, row.Line_ID)} · {formatDateTime(row.Usage_Datetime, language)}
                  </p>
                </div>
                <div className="text-end">
                  {row.Subscription_ID ? (
                    <Badge tone="success">{t("usage.coveredBy")}</Badge>
                  ) : (
                    <div>
                      <Badge tone="warning">{t("usage.charged")}</Badge>
                      <p className="mt-1 num text-xs text-danger">
                        {t("usage.debitAmount")}: {((debit ?? 0) / 100).toFixed(2)} {t("common.egp")}
                      </p>
                    </div>
                  )}
                </div>
              </Card>
            );
          })}
        </div>
      )}
    </div>
  );
}

function linePhoneNumberSafe(lines: Array<{ Line_ID: number; Number_Assigns: Array<{ Number: { Phone_Number: string } }> }> | undefined, lineId: number): string {
  const line = lines?.find((l) => l.Line_ID === lineId);
  return line?.Number_Assigns[0]?.Number?.Phone_Number ?? `#${lineId}`;
}
