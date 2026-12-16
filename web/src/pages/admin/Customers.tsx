import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { useTranslation } from "react-i18next";
import { endpoints } from "../../api/endpoints";
import { Card, EmptyState, ErrorState, ListSkeleton, Pagination, StatusBadge, Table, Td, Th } from "../../components/ui";
import { formatDate } from "../../i18n";
import { useAuth } from "../../auth/AuthContext";

export default function AdminCustomers() {
  const { t } = useTranslation();
  const { language } = useAuth();
  const [page, setPage] = useState(1);
  const query = useQuery({ queryKey: ["admin-customers", page], queryFn: () => endpoints.adminCustomers({ page, limit: 20 }) });

  if (query.isError) return <ErrorState message={(query.error as Error).message} onRetry={() => query.refetch()} />;

  return (
    <div className="space-y-4" data-testid="admin-customers">
      <h1 className="text-2xl font-extrabold">{t("admin.customers")}</h1>
      {query.isPending ? (
        <ListSkeleton rows={5} />
      ) : query.data!.data.length === 0 ? (
        <EmptyState icon="fa-users" title={t("admin.customers")} />
      ) : (
        <>
          <Card className="p-0">
            <Table
              head={
                <tr>
                  <Th>#</Th>
                  <Th>{t("profile.name")}</Th>
                  <Th>{t("profile.email")}</Th>
                  <Th>{t("admin.customer")}</Th>
                  <Th>{t("nav.inventory")}</Th>
                  <Th>{t("transactions.status")}</Th>
                  <Th>{t("profile.memberSince")}</Th>
                </tr>
              }
            >
              {query.data!.data.map((customer) => (
                <tr key={customer.Customer_ID} className="border-t border-border">
                  <Td className="num">{customer.Customer_ID}</Td>
                  <Td className="font-semibold">{customer.Full_Name}</Td>
                  <Td dir="ltr">{customer.Email ?? "-"}</Td>
                  <Td>{customer.Governorate}</Td>
                  <Td className="num">{customer.Mobile_Lines.length}</Td>
                  <Td>
                    <StatusBadge status={customer.Customer_Status} />
                  </Td>
                  <Td className="num">{formatDate(customer.Registration_Date, language)}</Td>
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
