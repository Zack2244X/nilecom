import { useQuery } from "@tanstack/react-query";
import { Link } from "react-router-dom";
import { useTranslation } from "react-i18next";
import Chart from "react-apexcharts";
import { endpoints } from "../../api/endpoints";
import { Badge, Card, ErrorState, ListSkeleton, SectionTitle } from "../../components/ui";
import { useAuth } from "../../auth/AuthContext";

export default function AdminDashboard() {
  const { t } = useTranslation();
  const { language, theme } = useAuth();
  const dash = useQuery({ queryKey: ["admin-dashboard"], queryFn: endpoints.dashboard, staleTime: 20_000 });
  const insights = useQuery({ queryKey: ["admin-insights"], queryFn: endpoints.insights, staleTime: 20_000 });
  const charts = useQuery({ queryKey: ["admin-charts"], queryFn: endpoints.charts, staleTime: 60_000 });
  const audit = useQuery({ queryKey: ["admin-audit", 1, 8], queryFn: () => endpoints.auditLogs({ page: 1, limit: 8 }), staleTime: 15_000 });

  if (dash.isError) return <ErrorState message={(dash.error as Error).message} onRetry={() => dash.refetch()} />;
  if (dash.isPending) return <ListSkeleton rows={5} />;

  const gridColor = theme === "dark" ? "#292137" : "#E7E3EF";
  const labelColor = theme === "dark" ? "#9C94AD" : "#6B6478";

  const usageSeries = [{ name: t("admin.usageByDay"), data: (charts.data?.usageByDay ?? []).map((d) => Number(d.units ?? 0)) }];
  const usageCategories = (charts.data?.usageByDay ?? []).map((d) => d.day);
  const revenueSeries = [
    { name: t("transactions.type.Recharge"), data: (charts.data?.revenueByDay ?? []).map((d) => Number(d.recharge ?? 0) / 100) },
    { name: t("transactions.type.Plan_Purchase"), data: (charts.data?.revenueByDay ?? []).map((d) => Number(d.purchases ?? 0) / 100) },
  ];
  const revenueCategories = (charts.data?.revenueByDay ?? []).map((d) => d.day);

  const priorityTone: Record<string, "danger" | "warning" | "info"> = { high: "danger", medium: "warning", low: "info" };

  return (
    <div className="space-y-6" data-testid="admin-dashboard">
      <h1 className="text-2xl font-extrabold">{t("admin.dashboard")}</h1>

      {/* Human sentences first (30-design-product.md dashboard order). */}
      <Card className="hero-mesh text-white">
        <ul className="space-y-2 text-sm leading-7" data-testid="dashboard-sentences">
          {dash.data.sentences.map((sentence, idx) => (
            <li key={idx}>
              <i className="fa-solid fa-circle-info me-2 text-white/70" aria-hidden="true" />
              {sentence}
            </li>
          ))}
        </ul>
      </Card>

      {/* Deviations and priorities with one action each. */}
      <section>
        <SectionTitle>{t("admin.insights")}</SectionTitle>
        {insights.isPending ? (
          <ListSkeleton rows={2} />
        ) : (insights.data?.length ?? 0) === 0 ? (
          <Card className="text-sm text-muted">{t("common.loading")}: 0</Card>
        ) : (
          <div className="grid gap-3 md:grid-cols-2">
            {insights.data!.map((insight, idx) => (
              <Card key={idx} className="flex flex-col gap-3">
                <div className="flex items-start justify-between gap-2">
                  <p className="text-sm font-semibold">{insight.rule}</p>
                  <Badge tone={priorityTone[insight.priority] ?? "info"}>{insight.priority}</Badge>
                </div>
                <ul className="space-y-1 text-xs text-muted">
                  {insight.items.slice(0, 4).map((item, itemIdx) => (
                    <li key={itemIdx} className="num">
                      {Object.entries(item)
                        .map(([k, v]) => `${k}: ${typeof v === "number" ? (k.toLowerCase().includes("balance") || k.toLowerCase().includes("units") ? v / 1000 : v) : v}`)
                        .join(" · ")}
                    </li>
                  ))}
                </ul>
                <Link to={insight.action.replace("/admin", "/admin")} className="text-xs font-semibold text-primary hover:underline">
                  {t("admin.action")} <i className="fa-solid fa-arrow-left rtl:inline-block" aria-hidden="true" />
                </Link>
              </Card>
            ))}
          </div>
        )}
      </section>

      {/* Charts */}
      <section className="grid gap-4 lg:grid-cols-2">
        <Card>
          <SectionTitle>{t("admin.usageByDay")}</SectionTitle>
          {usageCategories.length === 0 ? (
            <p className="text-sm text-muted">-</p>
          ) : (
            <Chart
              type="area"
              height={260}
              options={{
                chart: { background: "transparent", toolbar: { show: false }, fontFamily: "inherit" },
                theme: { mode: theme },
                stroke: { curve: "smooth", width: 2 },
                colors: ["var(--primary)"],
                fill: { type: "gradient", gradient: { shadeIntensity: 0.4, opacityFrom: 0.35, opacityTo: 0.05 } },
                grid: { borderColor: gridColor },
                xaxis: { categories: usageCategories, labels: { style: { colors: labelColor } }, tickAmount: 8 },
                yaxis: { labels: { style: { colors: labelColor } } },
                legend: { labels: { colors: labelColor } },
                dataLabels: { enabled: false },
              }}
              series={usageSeries}
            />
          )}
        </Card>
        <Card>
          <SectionTitle>{t("admin.revenueByDay")}</SectionTitle>
          {revenueCategories.length === 0 ? (
            <p className="text-sm text-muted">-</p>
          ) : (
            <Chart
              type="bar"
              height={260}
              options={{
                chart: { background: "transparent", toolbar: { show: false }, fontFamily: "inherit", stacked: true },
                theme: { mode: theme },
                colors: ["var(--primary)", "var(--gold)"],
                grid: { borderColor: gridColor },
                xaxis: { categories: revenueCategories, labels: { style: { colors: labelColor } }, tickAmount: 8 },
                yaxis: { labels: { style: { colors: labelColor } } },
                legend: { labels: { colors: labelColor } },
                dataLabels: { enabled: false },
              }}
              series={revenueSeries}
            />
          )}
        </Card>
      </section>

      {/* Audit feed */}
      <section>
        <SectionTitle>{t("admin.auditLog")}</SectionTitle>
        <Card className="space-y-2 text-xs">
          {(audit.data?.data ?? []).map((log) => (
            <div key={log.Log_ID} className="flex items-center justify-between border-b border-border pb-2 last:border-0">
              <span className="font-semibold num" dir="ltr">
                {log.Action}
              </span>
              <span className="text-muted num">{new Date(log.Created_At).toLocaleString(language === "ar" ? "ar-EG" : "en-GB", { numberingSystem: "latn" })}</span>
            </div>
          ))}
        </Card>
      </section>
      <span className="hidden">{language}</span>
    </div>
  );
}
