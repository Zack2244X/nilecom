import { runInTx } from "../db/tx";
import { prisma } from "../db/client";
import { conflict, notFound } from "../utils/errors";
import { ErrorCode } from "../utils/errors";
import { writeAudit } from "./audit.service";

// Lines and the number/SIM assignment cycle with B3: one open assignment per
// line, per number and per SIM (End_Date IS NULL). Assigning closes the previous
// open assignment on both sides inside the same transaction.

export async function listLinesForCustomer(customerId: number) {
  const lines = await prisma.mobileLine.findMany({
    where: { Customer_ID: customerId },
    orderBy: { Line_ID: "asc" },
    include: {
      Number_Assigns: { where: { End_Date: null }, include: { Number: true } },
      SIM_Assigns: { where: { End_Date: null }, include: { SIM: true } },
      Subscriptions: { where: { Subscription_Status: "Active" }, include: { Plan: { include: { Allowances: { include: { Service_Type: true } } } } } },
    },
  });
  return lines;
}

export async function getLineForCustomer(lineId: number, customerId: number) {
  const line = await prisma.mobileLine.findFirst({
    where: { Line_ID: lineId, Customer_ID: customerId },
    include: {
      Number_Assigns: { where: { End_Date: null }, include: { Number: true } },
      SIM_Assigns: { where: { End_Date: null }, include: { SIM: true } },
      Subscriptions: { where: { Subscription_Status: "Active" }, include: { Plan: { include: { Allowances: { include: { Service_Type: true } } } } } },
    },
  });
  if (!line) throw notFound("Line not found");
  return line;
}

export async function adminListLines() {
  return prisma.mobileLine.findMany({
    orderBy: { Line_ID: "asc" },
    include: {
      Customer: { select: { Full_Name: true, Customer_Status: true } },
      Number_Assigns: { where: { End_Date: null }, include: { Number: true } },
      SIM_Assigns: { where: { End_Date: null }, include: { SIM: true } },
    },
  });
}

export async function adminListNumbers() {
  return prisma.phoneNumber.findMany({ orderBy: { Number_ID: "asc" } });
}

export async function adminListSims() {
  return prisma.simCard.findMany({ orderBy: { SIM_ID: "asc" } });
}

async function closeOpenAssignments(
  tx: Parameters<Parameters<typeof runInTx>[0]>[0],
  kind: "number" | "sim",
  lineId: number,
  itemId: number
): Promise<void> {
  if (kind === "number") {
    await tx.numberAssignment.updateMany({ where: { Line_ID: lineId, End_Date: null }, data: { End_Date: new Date() } });
    await tx.numberAssignment.updateMany({ where: { Number_ID: itemId, End_Date: null }, data: { End_Date: new Date() } });
  } else {
    await tx.simAssignment.updateMany({ where: { Line_ID: lineId, End_Date: null }, data: { End_Date: new Date() } });
    await tx.simAssignment.updateMany({ where: { SIM_ID: itemId, End_Date: null }, data: { End_Date: new Date() } });
  }
}

export async function assignNumber(lineId: number, numberId: number, actor: { id: number; label: string }) {
  return runInTx(async (tx) => {
    const line = await tx.mobileLine.findUnique({ where: { Line_ID: lineId } });
    if (!line) throw notFound("Line not found");
    const number = await tx.phoneNumber.findUnique({ where: { Number_ID: numberId } });
    if (!number) throw notFound("Number not found");
    if (["Assigned", "Retired"].includes(number.Number_Status)) {
      throw conflict(ErrorCode.AssignmentConflict, "Number is not available for assignment", { status: number.Number_Status });
    }
    const openOnLine = await tx.numberAssignment.count({ where: { Line_ID: lineId, End_Date: null } });
    const openOnNumber = await tx.numberAssignment.count({ where: { Number_ID: numberId, End_Date: null } });
    if (openOnLine > 0 || openOnNumber > 0) {
      throw conflict(ErrorCode.AssignmentConflict, "B3: an open assignment already exists on the line or the number");
    }
    await closeOpenAssignments(tx, "number", lineId, numberId);
    const assignment = await tx.numberAssignment.create({
      data: { Line_ID: lineId, Number_ID: numberId, Start_Date: new Date() },
    });
    await tx.phoneNumber.update({ where: { Number_ID: numberId }, data: { Number_Status: "Assigned" } });
    await writeAudit(tx, {
      actorType: "EMPLOYEE",
      actorId: actor.id,
      actorLabel: actor.label,
      action: "NUMBER_ASSIGNED",
      entityType: "NUMBER_ASSIGNMENTS",
      entityId: String(assignment.Assignment_ID),
      after: { lineId, numberId },
    });
    return assignment;
  });
}

export async function assignSim(lineId: number, simId: number, actor: { id: number; label: string }) {
  return runInTx(async (tx) => {
    const line = await tx.mobileLine.findUnique({ where: { Line_ID: lineId } });
    if (!line) throw notFound("Line not found");
    const sim = await tx.simCard.findUnique({ where: { SIM_ID: simId } });
    if (!sim) throw notFound("SIM not found");
    if (["Active", "Retired"].includes(sim.SIM_Status)) {
      throw conflict(ErrorCode.AssignmentConflict, "SIM is not available for assignment", { status: sim.SIM_Status });
    }
    const openOnLine = await tx.simAssignment.count({ where: { Line_ID: lineId, End_Date: null } });
    const openOnSim = await tx.simAssignment.count({ where: { SIM_ID: simId, End_Date: null } });
    if (openOnLine > 0 || openOnSim > 0) {
      throw conflict(ErrorCode.AssignmentConflict, "B3: an open assignment already exists on the line or the SIM");
    }
    await closeOpenAssignments(tx, "sim", lineId, simId);
    const assignment = await tx.simAssignment.create({
      data: { Line_ID: lineId, SIM_ID: simId, Start_Date: new Date() },
    });
    await tx.simCard.update({
      where: { SIM_ID: simId },
      data: { SIM_Status: "Active", Activation_Date: sim.Activation_Date ?? new Date() },
    });
    await writeAudit(tx, {
      actorType: "EMPLOYEE",
      actorId: actor.id,
      actorLabel: actor.label,
      action: "SIM_ASSIGNED",
      entityType: "SIM_ASSIGNMENTS",
      entityId: String(assignment.Assignment_ID),
      after: { lineId, simId },
    });
    return assignment;
  });
}
