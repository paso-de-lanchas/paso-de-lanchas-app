import { BoardingError } from "@/domain/boarding/boarding";
import type { Money } from "@/domain/shared/money";
import type { Prisma, PrismaClient } from "@/generated/prisma/client";

export type BoardingRefundMethodValue = "BALANCE" | "CASH" | "NONE";

type DbClient = Prisma.TransactionClient | PrismaClient;

export interface RecordBoardingCancellationInput {
  boardingId: string;
  cancelReason: string;
  cancelledAt: Date;
  cancelledById: string | null;
  refundMethod: BoardingRefundMethodValue;
  refundedAmount: Money;
  refundCashShiftId: string | null;
}

/**
 * Centraliza el registro de cancelación y devolución de un boleto en `boardings`
 * dentro de la transacción activa, garantizando coherencia con los CHECK de la base.
 */
export async function recordBoardingCancellation(
  tx: DbClient,
  input: RecordBoardingCancellationInput,
  options?: { requireBoarded?: boolean },
): Promise<void> {
  const requireBoarded = options?.requireBoarded ?? true;
  const refundedAmount =
    input.refundMethod === "NONE" ? "0.00" : input.refundedAmount.toDecimalString();
  const refundCashShiftId = input.refundMethod === "CASH" ? input.refundCashShiftId : null;

  const changed = await tx.boarding.updateMany({
    where: { id: input.boardingId, status: "BOARDED" },
    data: {
      status: "CANCELLED",
      cancelReason: input.cancelReason,
      cancelledAt: input.cancelledAt,
      cancelledById: input.cancelledById,
      refundMethod: input.refundMethod,
      refundedAmount,
      refundCashShiftId,
    },
  });

  if (requireBoarded && changed.count !== 1) {
    throw new BoardingError(
      "BOARDING_NOT_CANCELLABLE",
      "Este abordaje ya fue cancelado o reasignado.",
    );
  }
}

/**
 * Obtiene o abre el turno de caja del administrador que realiza una devolución en efectivo.
 * Si el actor no es administrador con muelle/computadora autorizada (p. ej. superadministrador
 * o proceso sin dispositivo del muelle) devuelve `null`, dejando la devolución como pendiente
 * de entregar en caja.
 */
export async function resolveRefundCashShiftInTx(
  tx: DbClient,
  input: {
    actorUserId: string | null;
    actorDeviceId?: string | null;
    at: Date;
  },
): Promise<string | null> {
  if (!input.actorUserId) return null;

  const existing = await tx.cashShift.findFirst({
    where: { adminId: input.actorUserId, closedAt: null },
    select: { id: true },
  });
  if (existing) return existing.id;

  if (!input.actorDeviceId) return null;

  const admin = await tx.user.findFirst({
    where: { id: input.actorUserId, role: "ADMIN", status: "ACTIVE", deletedAt: null },
    select: { dockId: true },
  });
  if (!admin?.dockId) return null;

  const device = await tx.authorizedDevice.findFirst({
    where: { id: input.actorDeviceId, dockId: admin.dockId, status: "APPROVED" },
    select: { id: true },
  });
  if (!device) return null;

  await tx.$executeRaw`
    INSERT INTO "cash_shifts" ("admin_id", "dock_id", "device_id", "opened_at")
    VALUES (${input.actorUserId}::uuid, ${admin.dockId}::uuid, ${input.actorDeviceId}::uuid, ${input.at})
    ON CONFLICT ("admin_id") WHERE "closed_at" IS NULL DO NOTHING
  `;

  const created = await tx.cashShift.findFirst({
    where: { adminId: input.actorUserId, closedAt: null },
    select: { id: true },
  });
  return created?.id ?? null;
}
