import { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useTranslation } from "react-i18next";
import toast from "react-hot-toast";
import { endpoints } from "../../api/endpoints";
import { Button, Card, EmptyState, ErrorState, Input, ListSkeleton, Pagination, Select, StatusBadge, Sheet, Table, Td, Th } from "../../components/ui";
import { formatDateTime } from "../../i18n";
import { useAuth } from "../../auth/AuthContext";

const STATUSES = ["Open", "In_Progress", "Resolved", "Closed"];

export default function AdminTickets() {
  const { t } = useTranslation();
  const { language } = useAuth();
  const queryClient = useQueryClient();
  const [page, setPage] = useState(1);
  const query = useQuery({ queryKey: ["admin-tickets", page], queryFn: () => endpoints.adminTickets({ page, limit: 20 }) });
  const [selected, setSelected] = useState<number | null>(null);
  const [form, setForm] = useState({ New_Status: "In_Progress", Description: "", Employee_ID: "" });
  const [busy, setBusy] = useState(false);

  if (query.isError) return <ErrorState message={(query.error as Error).message} onRetry={() => query.refetch()} />;

  async function submit() {
    if (!selected) return;
    setBusy(true);
    try {
      await endpoints.updateTicket(selected, {
        New_Status: form.New_Status,
        Description: form.Description,
        Employee_ID: form.Employee_ID ? Number(form.Employee_ID) : undefined,
      });
      toast.success(t("admin.updateStatus"));
      setSelected(null);
      await queryClient.invalidateQueries({ queryKey: ["admin-tickets"] });
    } catch (err) {
      toast.error((err as { response?: { data?: { error?: { message?: string } } } }).response?.data?.error?.message ?? (err as Error).message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="space-y-4" data-testid="admin-tickets">
      <h1 className="text-2xl font-extrabold">{t("admin.tickets")}</h1>
      {query.isPending ? (
        <ListSkeleton rows={5} />
      ) : query.data!.data.length === 0 ? (
        <EmptyState icon="fa-headset" title={t("admin.tickets")} />
      ) : (
        <>
          <Card className="p-0">
            <Table
              head={
                <tr>
                  <Th>#</Th>
                  <Th>{t("admin.customer")}</Th>
                  <Th>{t("tickets.subject")}</Th>
                  <Th>{t("tickets.category")}</Th>
                  <Th>{t("tickets.priority")}</Th>
                  <Th>{t("transactions.status")}</Th>
                  <Th>{t("tickets.timeline")}</Th>
                  <Th>{t("admin.action")}</Th>
                </tr>
              }
            >
              {query.data!.data.map((ticket) => (
                <tr key={ticket.Ticket_ID} className="border-t border-border">
                  <Td className="num">{ticket.Ticket_ID}</Td>
                  <Td>{ticket.Customer?.Full_Name ?? "-"}</Td>
                  <Td>{ticket.Subject}</Td>
                  <Td>{t(`category.${ticket.Category}`, { defaultValue: ticket.Category })}</Td>
                  <Td>{t(`priority.${ticket.Priority}`, { defaultValue: ticket.Priority })}</Td>
                  <Td>
                    <StatusBadge status={ticket.Ticket_Status} />
                  </Td>
                  <Td className="num">{formatDateTime(ticket.Created_Datetime, language)}</Td>
                  <Td>
                    <Button
                      variant="secondary"
                      onClick={() => {
                        setSelected(ticket.Ticket_ID);
                        setForm({ New_Status: "In_Progress", Description: "", Employee_ID: "" });
                      }}
                    >
                      {t("admin.updateStatus")}
                    </Button>
                  </Td>
                </tr>
              ))}
            </Table>
          </Card>
          <Pagination page={query.data!.meta.page} totalPages={query.data!.meta.totalPages} onChange={setPage} />
        </>
      )}

      <Sheet open={selected !== null} onClose={() => setSelected(null)} title={t("admin.updateStatus")}>
        <div className="space-y-3">
          <Select label={t("transactions.status")} value={form.New_Status} onChange={(e) => setForm({ ...form, New_Status: e.target.value })}>
            {STATUSES.map((s) => (
              <option key={s} value={s}>
                {t(`status.${s}`)}
              </option>
            ))}
          </Select>
          <label className="block">
            <span className="mb-1.5 block text-sm font-semibold">{t("tickets.description")}</span>
            <textarea
              value={form.Description}
              onChange={(e) => setForm({ ...form, Description: e.target.value })}
              className="w-full rounded-card border border-border bg-surface px-4 py-2.5 text-sm outline-none focus:border-primary"
              rows={3}
              maxLength={1000}
            />
          </label>
          <Input label={`${t("admin.assignEmployee")} (ID)`} type="number" value={form.Employee_ID} onChange={(e) => setForm({ ...form, Employee_ID: e.target.value })} dir="ltr" />
          <Button full loading={busy} onClick={submit} disabled={!form.Description} data-testid="submit-ticket-update">
            {t("common.confirm")}
          </Button>
        </div>
      </Sheet>
      <span className="hidden">{language}</span>
    </div>
  );
}
