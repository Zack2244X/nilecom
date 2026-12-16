import { prisma } from "../db/client";
import { TICKET_SLA_HOURS } from "../constants/domain";

// Admin dashboard: every number is live from the API and every insight has an
// explainable rule (30-design-product.md). No decorative numbers.

export async function dashboardSummary() {
  const since24h = new Date(Date.now() - TICKET_SLA_HOURS * 3_600_000);
  const [
    customerCount,
    activeLines,
    activeSubscriptions,
    openTickets,
    overdueTickets,
    pendingPayments,
    monthRevenue,
    monthUsage,
  ] = await Promise.all([
    prisma.customer.count(),
    prisma.mobileLine.count({ where: { Line_Status: "Active" } }),
    prisma.subscription.count({ where: { Subscription_Status: "Active" } }),
    prisma.supportTicket.count({ where: { Ticket_Status: { in: ["Open", "In_Progress"] } } }),
    prisma.supportTicket.count({ where: { Ticket_Status: { in: ["Open", "In_Progress"] }, Created_Datetime: { lt: since24h } } }),
    prisma.transaction.count({ where: { Transaction_Status: "Pending", Transaction_Type: { in: ["Recharge", "Plan_Purchase"] } } }),
    prisma.transaction.aggregate({
      where: { Transaction_Status: "Completed", Transaction_Type: { in: ["Recharge", "Plan_Purchase"] }, Transaction_Datetime: { gte: new Date(Date.now() - 30 * 86_400_000) } },
      _sum: { Amount: true },
    }),
    prisma.usageRecord.aggregate({
      where: { Usage_Datetime: { gte: new Date(Date.now() - 7 * 86_400_000) } },
      _count: { Usage_ID: true },
      _sum: { Consumed_Units: true },
    }),
  ]);

  return {
    sentences: [
      `${customerCount} customers are registered, ${activeLines} lines are active.`,
      `${activeSubscriptions} subscriptions are currently running.`,
      `${openTickets} tickets need attention, ${overdueTickets} of them older than ${TICKET_SLA_HOURS} hours.`,
      `${pendingPayments} payments are waiting in their payment window.`,
      `Last 30 days collected ${(monthRevenue._sum.Amount ?? 0) / 100} EGP across recharges and plan purchases.`,
      `Last 7 days logged ${monthUsage._count.Usage_ID} usage events (${((monthUsage._sum.Consumed_Units ?? 0) / 1000).toFixed(0)} units).`,
    ],
    metrics: {
      customers: customerCount,
      activeLines,
      activeSubscriptions,
      openTickets,
      overdueTickets,
      pendingPayments,
      monthRevenue: monthRevenue._sum.Amount ?? 0,
      weekUsageEvents: monthUsage._count.Usage_ID,
      weekUsageUnits: (monthUsage._sum.Consumed_Units ?? 0) / 1000,
    },
  };
}

export interface Insight {
  rule: string;
  priority: "high" | "medium" | "low";
  action: string;
  items: Array<Record<string, unknown>>;
}

export async function dashboardInsights(): Promise<Insight[]> {
  const since24h = new Date(Date.now() - TICKET_SLA_HOURS * 3_600_000);
  const weekAgo = new Date(Date.now() - 7 * 86_400_000);
  const priorWeek = new Date(Date.now() - 14 * 86_400_000);

  const overdue = await prisma.supportTicket.findMany({
    where: { Ticket_Status: { in: ["Open", "In_Progress"] }, Created_Datetime: { lt: since24h } },
    include: { Customer: { select: { Full_Name: true } } },
    orderBy: { Created_Datetime: "asc" },
    take: 10,
  });

  const linesWithoutOpenNumber = await prisma.mobileLine.findMany({
    where: { Line_Status: "Active", Number_Assigns: { none: { End_Date: null } } },
    include: { Customer: { select: { Full_Name: true } } },
    take: 10,
  });

  const currentWeek = await prisma.usageRecord.groupBy({
    by: ["Line_ID"],
    where: { Usage_Datetime: { gte: weekAgo } },
    _sum: { Consumed_Units: true },
  });
  const previousWeek = await prisma.usageRecord.groupBy({
    by: ["Line_ID"],
    where: { Usage_Datetime: { gte: priorWeek, lt: weekAgo } },
    _sum: { Consumed_Units: true },
  });
  const prevMap = new Map(previousWeek.map((p) => [p.Line_ID, p._sum.Consumed_Units ?? 0]));
  const spikes = currentWeek
    .map((c) => {
      const prev = prevMap.get(c.Line_ID) ?? 0;
      const current = c._sum.Consumed_Units ?? 0;
      return { lineId: c.Line_ID, current, prev, growth: prev > 0 ? current / prev : current > 0 ? Infinity : 0 };
    })
    .filter((r) => r.prev > 0 && r.growth >= 2)
    .sort((a, b) => b.growth - a.growth)
    .slice(0, 5);

  const completed = await prisma.transaction.findMany({
    where: { Transaction_Status: "Completed" },
    select: { Line_ID: true, Transaction_Type: true, Amount: true },
  });
  const balanceByLine = new Map<number, number>();
  for (const t of completed) {
    const delta = t.Transaction_Type === "Recharge" ? t.Amount : -t.Amount;
    balanceByLine.set(t.Line_ID, (balanceByLine.get(t.Line_ID) ?? 0) + delta);
  }
  const lowBalance = [...balanceByLine.entries()]
    .filter(([, balance]) => balance < 5000) // under 50 EGP
    .sort((a, b) => a[1] - b[1])
    .slice(0, 5)
    .map(([lineId, balance]) => ({ lineId, balance }));

  const insights: Insight[] = [];
  if (overdue.length > 0) {
    insights.push({
      rule: `Tickets open longer than ${TICKET_SLA_HOURS}h (SLA breach).`,
      priority: "high",
      action: "/admin/tickets?filter=overdue",
      items: overdue.map((t) => ({ ticketId: t.Ticket_ID, subject: t.Subject, customer: t.Customer.Full_Name, ageHours: Math.floor((Date.now() - t.Created_Datetime.getTime()) / 3_600_000) })),
    });
  }
  if (linesWithoutOpenNumber.length > 0) {
    insights.push({
      rule: "Active lines without an open number assignment (B3 gap).",
      priority: "medium",
      action: "/admin/lines",
      items: linesWithoutOpenNumber.map((l) => ({ lineId: l.Line_ID, customer: l.Customer.Full_Name })),
    });
  }
  if (spikes.length > 0) {
    insights.push({
      rule: "Usage this week at least 2x the previous week per line.",
      priority: "medium",
      action: "/admin/lines",
      items: spikes.map((s) => ({ lineId: s.lineId, growth: `${s.growth.toFixed(1)}x`, currentUnits: s.current / 1000, previousUnits: s.prev / 1000 })),
    });
  }
  if (lowBalance.length > 0) {
    insights.push({
      rule: "Lines with a computed balance under 50 EGP (recharge candidates).",
      priority: "low",
      action: "/admin/transactions?filter=recharge",
      items: lowBalance.map((l) => ({ lineId: l.lineId, balance: l.balance / 100 })),
    });
  }
  return insights;
}

export async function dashboardCharts() {
  const since = new Date(Date.now() - 180 * 86_400_000);
  const usageByDay = await prisma.$queryRawUnsafe(
    `SELECT date(Usage_Datetime / 1000, 'unixepoch') AS day, SUM(Consumed_Units) AS units, COUNT(*) AS events
     FROM USAGE_RECORDS WHERE Usage_Datetime >= ? GROUP BY day ORDER BY day`,
    since.getTime()
  );
  const revenueByDay = await prisma.$queryRawUnsafe(
    `SELECT date(Transaction_Datetime / 1000, 'unixepoch') AS day,
            SUM(CASE WHEN Transaction_Type = 'Recharge' THEN Amount ELSE 0 END) AS recharge,
            SUM(CASE WHEN Transaction_Type = 'Plan_Purchase' THEN Amount ELSE 0 END) AS purchases
     FROM TRANSACTIONS WHERE Transaction_Status = 'Completed' AND Transaction_Datetime >= ? GROUP BY day ORDER BY day`,
    since.getTime()
  );
  const planDistribution = await prisma.subscription.groupBy({
    by: ["Plan_ID"],
    where: { Subscription_Status: "Active" },
    _count: { Subscription_ID: true },
  });
  const plans = await prisma.plan.findMany({ select: { Plan_ID: true, Plan_Name: true } });
  const normalize = (rows: unknown): unknown =>
    JSON.parse(
      JSON.stringify(rows, (_k, v) => {
        if (typeof v === "bigint") return Number(v);
        return v;
      })
    );
  return {
    usageByDay: normalize(usageByDay),
    revenueByDay: normalize(revenueByDay),
    planDistribution: planDistribution.map((p) => ({
      plan: plans.find((x) => x.Plan_ID === p.Plan_ID)?.Plan_Name ?? `Plan ${p.Plan_ID}`,
      activeSubscriptions: p._count.Subscription_ID,
    })),
  };
}

export async function listAuditLogs(query: Record<string, unknown>) {
  const { page, limit, skip } = parse(query);
  const [total, rows] = await Promise.all([
    prisma.auditLog.count(),
    prisma.auditLog.findMany({ orderBy: { Created_At: "desc" }, skip, take: limit }),
  ]);
  return { data: rows, meta: { page, limit, total, totalPages: Math.max(1, Math.ceil(total / limit)) } };
}

function parse(query: Record<string, unknown>): { page: number; limit: number; skip: number } {
  const page = Math.max(1, Number(query.page ?? 1) || 1);
  const limit = Math.min(100, Math.max(1, Number(query.limit ?? 20) || 20));
  return { page, limit, skip: (page - 1) * limit };
}
