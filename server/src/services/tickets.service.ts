import { runInTx } from "../db/tx";
import { prisma } from "../db/client";
import { conflict, notFound } from "../utils/errors";
import { ErrorCode } from "../utils/errors";
import { TICKET_CATEGORIES, TICKET_PRIORITIES, TICKET_STATUSES } from "../constants/domain";
import { z } from "zod";
import { writeAudit } from "./audit.service";

export const createTicketInput = z.object({
  Line_ID: z.number().int().positive().nullable().optional(),
  Category: z.enum(TICKET_CATEGORIES),
  Priority: z.enum(TICKET_PRIORITIES),
  Subject: z.string().min(4).max(150),
  Description: z.string().min(4).max(2000),
});

export const ticketUpdateInput = z.object({
  New_Status: z.enum(TICKET_STATUSES),
  Description: z.string().min(3).max(1000),
  Employee_ID: z.number().int().positive().optional(),
});

export async function createTicket(input: z.infer<typeof createTicketInput>, customerId: number, actorLabel: string) {
  return runInTx(async (tx) => {
    if (input.Line_ID) {
      const line = await tx.mobileLine.findUnique({ where: { Line_ID: input.Line_ID } });
      if (!line || line.Customer_ID !== customerId) throw notFound("Line not found");
    }
    const ticket = await tx.supportTicket.create({
      data: {
        Customer_ID: customerId,
        Line_ID: input.Line_ID ?? null,
        Category: input.Category,
        Priority: input.Priority,
        Ticket_Status: "Open",
        Subject: input.Subject,
        Description: input.Description,
        Created_Datetime: new Date(),
      },
    });
    await tx.ticketUpdate.create({
      data: {
        Ticket_ID: ticket.Ticket_ID,
        Update_No: 1,
        Employee_ID: 1,
        Update_Datetime: new Date(),
        Old_Status: null,
        New_Status: "Open",
        Description: "Ticket logged through the portal.",
      },
    });
    await writeAudit(tx, {
      actorType: "CUSTOMER",
      actorId: customerId,
      actorLabel,
      action: "TICKET_CREATED",
      entityType: "SUPPORT_TICKETS",
      entityId: String(ticket.Ticket_ID),
      after: { subject: ticket.Subject, priority: ticket.Priority },
    });
    return ticket;
  });
}

export async function listTicketsForCustomer(customerId: number) {
  return prisma.supportTicket.findMany({
    where: { Customer_ID: customerId },
    orderBy: { Created_Datetime: "desc" },
    include: { Updates: { orderBy: { Update_No: "asc" } }, Line: { select: { Line_ID: true } } },
  });
}

export async function getTicketForCustomer(ticketId: number, customerId: number) {
  const ticket = await prisma.supportTicket.findFirst({
    where: { Ticket_ID: ticketId, Customer_ID: customerId },
    include: {
      Updates: { orderBy: { Update_No: "asc" }, include: { Employee: { select: { Full_Name: true } } } },
      Line: true,
      Employee: { select: { Full_Name: true } },
    },
  });
  if (!ticket) throw notFound("Ticket not found");
  return ticket;
}

export async function getTicketForAdmin(ticketId: number) {
  const ticket = await prisma.supportTicket.findUnique({
    where: { Ticket_ID: ticketId },
    include: {
      Updates: { orderBy: { Update_No: "asc" }, include: { Employee: { select: { Full_Name: true } } } },
      Line: true,
      Employee: { select: { Full_Name: true } },
      Customer: { select: { Full_Name: true, Email: true } },
    },
  });
  if (!ticket) throw notFound("Ticket not found");
  return ticket;
}

export async function updateTicketByAdmin(ticketId: number, input: z.infer<typeof ticketUpdateInput>, actor: { id: number; label: string }) {
  return runInTx(async (tx) => {
    const ticket = await tx.supportTicket.findUnique({ where: { Ticket_ID: ticketId } });
    if (!ticket) throw notFound("Ticket not found");
    if (ticket.Ticket_Status === input.New_Status) {
      throw conflict(ErrorCode.Conflict, "Ticket is already in this status");
    }
    const last = await tx.ticketUpdate.findFirst({ where: { Ticket_ID: ticketId }, orderBy: { Update_No: "desc" } });
    const employeeId = input.Employee_ID ?? actor.id;
    await tx.ticketUpdate.create({
      data: {
        Ticket_ID: ticketId,
        Update_No: (last?.Update_No ?? 0) + 1,
        Employee_ID: employeeId,
        Update_Datetime: new Date(),
        Old_Status: ticket.Ticket_Status,
        New_Status: input.New_Status,
        Description: input.Description,
      },
    });
    const updated = await tx.supportTicket.update({
      where: { Ticket_ID: ticketId },
      data: {
        Ticket_Status: input.New_Status,
        Employee_ID: employeeId,
        Closed_Datetime: input.New_Status === "Closed" ? new Date() : null,
      },
    });
    await writeAudit(tx, {
      actorType: "EMPLOYEE",
      actorId: actor.id,
      actorLabel: actor.label,
      action: "TICKET_UPDATED",
      entityType: "SUPPORT_TICKETS",
      entityId: String(ticketId),
      before: { status: ticket.Ticket_Status },
      after: { status: input.New_Status, assigned: employeeId },
    });
    return updated;
  });
}
