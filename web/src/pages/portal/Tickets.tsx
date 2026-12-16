import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { useTranslation } from "react-i18next";
import toast from "react-hot-toast";
import { endpoints } from "../../api/endpoints";
import { Button, Card, EmptyState, ErrorState, Input, ListSkeleton, Select, Sheet, StatusBadge } from "../../components/ui";
import { formatDateTime } from "../../i18n";
import { useAuth } from "../../auth/AuthContext";
import { useMyLines, linePhoneNumber } from "./Home";

const CATEGORIES = ["Billing", "Recharge", "Line_Suspension", "Account", "Technical", "Other"] as const;
const PRIORITIES = ["Low", "Medium", "High", "Urgent"] as const;

export default function Tickets() {
  const { t } = useTranslation();
  const { language } = useAuth();
  const linesQuery = useMyLines();
  const ticketsQuery = useQuery({ queryKey: ["tickets"], queryFn: endpoints.myTickets, staleTime: 20_000 });
  const [open, setOpen] = useState(false);
  const [selectedId, setSelectedId] = useState<number | null>(null);
  const [form, setForm] = useState({ subject: "", description: "", category: "Billing", priority: "Medium", lineId: "" });
  const [submitting, setSubmitting] = useState(false);

  const detailQuery = useQuery({
    queryKey: ["ticket", selectedId],
    queryFn: () => endpoints.myTicket(selectedId!),
    enabled: selectedId !== null,
  });

  if (ticketsQuery.isError) return <ErrorState message={(ticketsQuery.error as Error).message} onRetry={() => ticketsQuery.refetch()} />;

  const tickets = ticketsQuery.data ?? [];

  async function submit() {
    setSubmitting(true);
    try {
      const ticket = await endpoints.createTicket({
        Line_ID: form.lineId ? Number(form.lineId) : null,
        Category: form.category,
        Priority: form.priority,
        Subject: form.subject,
        Description: form.description,
      });
      toast.success(t("tickets.created", { id: ticket.Ticket_ID }));
      setOpen(false);
      setForm({ subject: "", description: "", category: "Billing", priority: "Medium", lineId: "" });
      await ticketsQuery.refetch();
    } catch (err) {
      toast.error((err as { response?: { data?: { error?: { message?: string } } } }).response?.data?.error?.message ?? (err as Error).message);
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="space-y-4" data-testid="tickets-page">
      <div className="flex items-center justify-between">
        <h1 className="text-2xl font-extrabold">{t("tickets.title")}</h1>
        <Button icon="fa-plus" onClick={() => setOpen(true)} data-testid="new-ticket">
          {t("tickets.new")}
        </Button>
      </div>

      {ticketsQuery.isPending ? (
        <ListSkeleton rows={3} />
      ) : tickets.length === 0 ? (
        <EmptyState icon="fa-headset" title={t("tickets.noTickets")} action={<Button onClick={() => setOpen(true)}>{t("tickets.new")}</Button>} />
      ) : (
        <div className="space-y-2">
          {tickets.map((ticket) => (
            <Card key={ticket.Ticket_ID} className="flex flex-wrap items-center justify-between gap-2 py-4">
              <button className="text-start" onClick={() => setSelectedId(ticket.Ticket_ID)}>
                <p className="font-semibold" data-testid={`ticket-subject-${ticket.Ticket_ID}`}>
                  #{ticket.Ticket_ID} · {ticket.Subject}
                </p>
                <p className="mt-0.5 text-xs text-muted num">{formatDateTime(ticket.Created_Datetime, language)}</p>
              </button>
              <div className="flex items-center gap-2">
                <StatusBadge status={ticket.Ticket_Status} />
                <Button variant="ghost" onClick={() => setSelectedId(ticket.Ticket_ID)}>
                  {t("common.details")}
                </Button>
              </div>
            </Card>
          ))}
        </div>
      )}

      {/* Create sheet: 3 mandatory fields max per the experience rules. */}
      <Sheet open={open} onClose={() => setOpen(false)} title={t("tickets.new")}>
        <div className="space-y-3">
          <Input label={t("tickets.subject")} value={form.subject} onChange={(e) => setForm({ ...form, subject: e.target.value })} maxLength={150} required />
          <Input label={t("tickets.description")} value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })} maxLength={2000} required />
          <Select label={t("tickets.category")} value={form.category} onChange={(e) => setForm({ ...form, category: e.target.value })}>
            {CATEGORIES.map((c) => (
              <option key={c} value={c}>
                {t(`category.${c}`)}
              </option>
            ))}
          </Select>
          <Select label={t("tickets.priority")} value={form.priority} onChange={(e) => setForm({ ...form, priority: e.target.value })}>
            {PRIORITIES.map((p) => (
              <option key={p} value={p}>
                {t(`priority.${p}`)}
              </option>
            ))}
          </Select>
          <Select label={t("tickets.line")} value={form.lineId} onChange={(e) => setForm({ ...form, lineId: e.target.value })}>
            <option value="">-</option>
            {(linesQuery.data ?? []).map((l) => (
              <option key={l.Line_ID} value={l.Line_ID}>
                {linePhoneNumber(l)}
              </option>
            ))}
          </Select>
          <Button full loading={submitting} onClick={submit} disabled={!form.subject || !form.description} data-testid="submit-ticket">
            {t("tickets.submit")}
          </Button>
        </div>
      </Sheet>

      {/* Detail sheet with the update timeline */}
      <Sheet open={selectedId !== null} onClose={() => setSelectedId(null)} title={t("tickets.title")}>
        {detailQuery.isPending ? (
          <ListSkeleton rows={2} />
        ) : detailQuery.isError || !detailQuery.data ? (
          <ErrorState message={t("transactions.noResults")} onRetry={() => detailQuery.refetch()} />
        ) : (
          <div className="space-y-3">
            <div className="flex items-center justify-between">
              <h4 className="font-bold">{detailQuery.data.Subject}</h4>
              <StatusBadge status={detailQuery.data.Ticket_Status} />
            </div>
            <p className="text-sm text-muted">{detailQuery.data.Description}</p>
            {detailQuery.data.Employee ? <p className="text-xs text-muted">{t("tickets.assignedTo", { name: detailQuery.data.Employee.Full_Name })}</p> : null}
            <div>
              <p className="mb-2 text-sm font-semibold">{t("tickets.timeline")}</p>
              <ol className="space-y-3 border-s-2 border-primary/20 ps-4">
                {detailQuery.data.Updates.map((update) => (
                  <li key={update.Update_No} className="relative">
                    <span className="absolute -start-[1.45rem] top-1.5 h-2.5 w-2.5 rounded-full bg-primary" aria-hidden="true" />
                    <p className="text-sm font-semibold">
                      {update.Old_Status ? `${t(`status.${update.Old_Status}`)} → ` : ""}
                      {t(`status.${update.New_Status}`)}
                    </p>
                    <p className="text-xs text-muted">{update.Description}</p>
                    <p className="text-xs text-muted num">
                      {update.Employee?.Full_Name} · {formatDateTime(update.Update_Datetime, language)}
                    </p>
                  </li>
                ))}
              </ol>
            </div>
            {detailQuery.data.Closed_Datetime ? <p className="text-xs text-muted num">{t("tickets.closedAt")}: {formatDateTime(detailQuery.data.Closed_Datetime, language)}</p> : null}
          </div>
        )}
      </Sheet>
      <span className="hidden">{language}</span>
    </div>
  );
}
