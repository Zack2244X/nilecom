import { prisma } from "../db/client";
import { buildMeta, parsePagination } from "../utils/pagination";
import { notFound } from "../utils/errors";

// Query services: unified server-side pagination and default newest-first sort
// for every list (10-technical.md section 4).

export async function listTransactionsForCustomer(customerId: number, query: Record<string, unknown>, lineIds?: number[]) {
  const { page, limit, skip } = parsePagination(query);
  const lines = lineIds ?? (await prisma.mobileLine.findMany({ where: { Customer_ID: customerId }, select: { Line_ID: true } })).map((l) => l.Line_ID);
  const where = { Line_ID: { in: lines }, ...(lineIds ? {} : {}) };
  const [total, rows] = await Promise.all([
    prisma.transaction.count({ where }),
    prisma.transaction.findMany({
      where,
      orderBy: { Transaction_Datetime: "desc" },
      skip,
      take: limit,
      include: { Line: { select: { Line_ID: true } } },
    }),
  ]);
  return { data: rows, meta: buildMeta(total, page, limit) };
}

export async function listTransactionsForAdmin(query: Record<string, unknown>) {
  const { page, limit, skip } = parsePagination(query);
  const [total, rows] = await Promise.all([
    prisma.transaction.count(),
    prisma.transaction.findMany({
      orderBy: { Transaction_Datetime: "desc" },
      skip,
      take: limit,
      include: { Line: { select: { Line_ID: true, Customer: { select: { Full_Name: true } } } } },
    }),
  ]);
  return { data: rows, meta: buildMeta(total, page, limit) };
}

export async function listUsageForCustomer(customerId: number, query: Record<string, unknown>) {
  const { page, limit, skip } = parsePagination(query);
  const lines = (await prisma.mobileLine.findMany({ where: { Customer_ID: customerId }, select: { Line_ID: true } })).map((l) => l.Line_ID);
  const where = { Line_ID: { in: lines } };
  const [total, rows] = await Promise.all([
    prisma.usageRecord.count({ where }),
    prisma.usageRecord.findMany({
      where,
      orderBy: { Usage_Datetime: "desc" },
      skip,
      take: limit,
      include: { Service_Type: { select: { Service_Name: true, Unit_Label: true } }, Charges: { include: { Transaction: { select: { Amount: true } } } } },
    }),
  ]);
  return { data: rows, meta: buildMeta(total, page, limit) };
}

export async function usageMonthlySummary(customerId: number) {
  const lines = (await prisma.mobileLine.findMany({ where: { Customer_ID: customerId }, select: { Line_ID: true } })).map((l) => l.Line_ID);
  const since = new Date(Date.now() - 180 * 86_400_000);
  const rows = await prisma.usageRecord.groupBy({
    by: ["Service_Type_ID"],
    where: { Line_ID: { in: lines }, Usage_Datetime: { gte: since } },
    _sum: { Consumed_Units: true },
    _count: { Usage_ID: true },
  });
  const services = await prisma.serviceType.findMany();
  return rows.map((r) => {
    const service = services.find((s) => s.Service_Type_ID === r.Service_Type_ID)!;
    return {
      serviceTypeId: r.Service_Type_ID,
      serviceName: service.Service_Name,
      unitLabel: service.Unit_Label,
      totalUnits: (r._sum.Consumed_Units ?? 0) / 1000,
      events: r._count.Usage_ID,
    };
  });
}

export async function listSubscriptionsForCustomer(customerId: number, query: Record<string, unknown>) {
  const { page, limit, skip } = parsePagination(query);
  const lines = (await prisma.mobileLine.findMany({ where: { Customer_ID: customerId }, select: { Line_ID: true } })).map((l) => l.Line_ID);
  const where = { Line_ID: { in: lines } };
  const [total, rows] = await Promise.all([
    prisma.subscription.count({ where }),
    prisma.subscription.findMany({
      where,
      orderBy: { Start_Date: "desc" },
      skip,
      take: limit,
      include: {
        Plan: { include: { Allowances: { include: { Service_Type: true } } } },
        Line: { select: { Line_ID: true } },
      },
    }),
  ]);
  const enriched = await Promise.all(
    rows.map(async (sub) => {
      const allowances = await Promise.all(
        sub.Plan.Allowances.map(async (a) => {
          const used = await prisma.usageRecord.aggregate({
            where: { Subscription_ID: sub.Subscription_ID, Service_Type_ID: a.Service_Type_ID },
            _sum: { Consumed_Units: true },
          });
          return {
            serviceTypeId: a.Service_Type_ID,
            serviceName: a.Service_Type.Service_Name,
            unitLabel: a.Service_Type.Unit_Label,
            includedUnits: a.Included_Units / 1000,
            usedUnits: (used._sum.Consumed_Units ?? 0) / 1000,
            remainingUnits: (a.Included_Units - (used._sum.Consumed_Units ?? 0)) / 1000,
            extraUnitPrice: a.Extra_Unit_Price / 10000,
          };
        })
      );
      return { ...sub, Allowance_Status: allowances };
    })
  );
  return { data: enriched, meta: buildMeta(total, page, limit) };
}

export async function listCustomersForAdmin(query: Record<string, unknown>) {
  const { page, limit, skip } = parsePagination(query);
  const [total, rows] = await Promise.all([
    prisma.customer.count(),
    prisma.customer.findMany({
      orderBy: { Customer_ID: "asc" },
      skip,
      take: limit,
      include: { Mobile_Lines: { select: { Line_ID: true, Line_Status: true } }, contactNumbers: true },
    }),
  ]);
  return { data: rows, meta: buildMeta(total, page, limit) };
}

export async function getCustomerForAdmin(customerId: number) {
  const customer = await prisma.customer.findUnique({
    where: { Customer_ID: customerId },
    include: { Mobile_Lines: true, contactNumbers: true, supportTickets: { orderBy: { Created_Datetime: "desc" }, take: 5 } },
  });
  if (!customer) throw notFound("Customer not found");
  return customer;
}
