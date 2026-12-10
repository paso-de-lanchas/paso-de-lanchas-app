import type {
  CashShiftMovementItem,
  CashShiftRepository,
  CashShiftView,
  DayDashboardReader,
  DockDayRow,
} from "@/application/cash/ports";
import { computeCashCut, type CashCutMovements } from "@/domain/cash/cash-cut";
import { DomainError } from "@/domain/shared/domain-error";
import { Money } from "@/domain/shared/money";
import type { Prisma, PrismaClient } from "@/generated/prisma/client";
import { auditLogData } from "@/infrastructure/audit/prisma-audit-logger";
import { prisma } from "@/infrastructure/db/prisma";

type Db = PrismaClient | Prisma.TransactionClient;
type ShiftRow = {
  id: string;
  adminId: string;
  openedAt: Date;
  closedAt: Date | null;
  countedCash: Prisma.Decimal | null;
  differenceNote: string | null;
  dock: { name: string };
  device: { name: string };
};

const shiftSelect = {
  id: true,
  adminId: true,
  openedAt: true,
  closedAt: true,
  countedCash: true,
  differenceNote: true,
  dock: { select: { name: true } },
  device: { select: { name: true } },
} as const;

/**
 * Movimientos en efectivo del turno, siempre calculados con la base:
 * - recargas: `wallet_transactions` TOPUP_CASH del turno;
 * - boletos: abordajes de ventas en efectivo del turno (cualquier estado, incluidas canceladas);
 * - devoluciones: boletos con `refund_method = 'CASH'` y `refund_cash_shift_id = shiftId`
 *   (salen de la caja del admin que entregó el efectivo, no de la del que vendió).
 */
async function movementsOf(db: Db, shiftId: string): Promise<CashCutMovements> {
  const [[topUps], [tickets], [refunds]] = await Promise.all([
    db.$queryRaw<Array<{ n: bigint; total: string }>>`
      SELECT count(*) AS n, coalesce(sum(amount), 0)::text AS total
      FROM wallet_transactions
      WHERE cash_shift_id = ${shiftId}::uuid AND type = 'TOPUP_CASH'`,
    db.$queryRaw<Array<{ n: bigint; total: string }>>`
      SELECT count(*) AS n,
             coalesce(sum(b.amount_charged), 0)::text AS total
      FROM boardings b
      JOIN sales s ON s.id = b.sale_id
      WHERE s.cash_shift_id = ${shiftId}::uuid AND s.payment_method = 'CASH'`,
    db.$queryRaw<Array<{ n: bigint; total: string }>>`
      SELECT count(*) AS n,
             coalesce(sum(b.refunded_amount), 0)::text AS total
      FROM boardings b
      WHERE b.refund_method = 'CASH'
        AND b.refund_cash_shift_id = ${shiftId}::uuid`,
  ]);
  return {
    cashTopUps: { count: Number(topUps.n), amount: Money.fromPesos(topUps.total) },
    ticketSales: { count: Number(tickets.n), amount: Money.fromPesos(tickets.total) },
    cashRefunds: {
      count: Number(refunds.n),
      amount: Money.fromPesos(refunds.total),
    },
  };
}

/** Cobros con saldo (QR) realizados por el admin durante el rango del turno (informativo). */
async function balanceSalesOf(
  db: Db,
  adminId: string,
  from: Date,
  to: Date | null,
): Promise<{ count: number; amountCents: number }> {
  const upper = to ?? new Date();
  const [row] = await db.$queryRaw<Array<{ n: bigint; total: string }>>`
    SELECT count(*) AS n, coalesce(sum(b.amount_charged), 0)::text AS total
    FROM boardings b
    JOIN sales s ON s.id = b.sale_id
    WHERE s.registered_by = ${adminId}::uuid
      AND s.payment_method = 'BALANCE'
      AND b.status = 'BOARDED'
      AND b.created_at >= ${from}
      AND b.created_at <= ${upper}`;
  return {
    count: Number(row.n),
    amountCents: Money.fromPesos(row.total).cents,
  };
}

/** Lista reciente de movimientos en efectivo del turno (recargas + boletos + devoluciones). */
async function recentMovementsOf(db: Db, shiftId: string): Promise<CashShiftMovementItem[]> {
  const [topUps, tickets, refunds] = await Promise.all([
    db.walletTransaction.findMany({
      where: { cashShiftId: shiftId, type: "TOPUP_CASH" },
      orderBy: { createdAt: "desc" },
      take: 25,
      select: {
        id: true,
        amount: true,
        createdAt: true,
        wallet: { select: { user: { select: { fullName: true } } } },
      },
    }),
    db.boarding.findMany({
      where: { sale: { cashShiftId: shiftId, paymentMethod: "CASH" } },
      orderBy: { createdAt: "desc" },
      take: 25,
      select: {
        id: true,
        ticketCode: true,
        fareCategory: true,
        amountCharged: true,
        createdAt: true,
      },
    }),
    db.boarding.findMany({
      where: { refundMethod: "CASH", refundCashShiftId: shiftId },
      orderBy: { cancelledAt: "desc" },
      take: 25,
      select: {
        id: true,
        ticketCode: true,
        fareCategory: true,
        refundedAmount: true,
        cancelledAt: true,
        createdAt: true,
      },
    }),
  ]);

  const items: CashShiftMovementItem[] = [
    ...topUps.map((t) => ({
      id: t.id,
      kind: "TOPUP_CASH" as const,
      passengerLabel: t.wallet.user.fullName,
      folio: `REC-${t.id.slice(0, 6).toUpperCase()}`,
      amountCents: Money.fromPesos(t.amount).cents,
      createdAt: t.createdAt,
    })),
    ...tickets.map((b) => ({
      id: b.id,
      kind: "TICKET_SALE" as const,
      passengerLabel:
        b.fareCategory === "GENERAL" ? "Sin cuenta (boleto)" : `Sin cuenta (${b.fareCategory})`,
      folio: b.ticketCode ?? `BOL-${b.id.slice(0, 6).toUpperCase()}`,
      amountCents: Money.fromPesos(b.amountCharged).cents,
      createdAt: b.createdAt,
    })),
    ...refunds.map((b) => ({
      id: `refund-${b.id}`,
      kind: "CASH_REFUND" as const,
      passengerLabel:
        b.fareCategory === "GENERAL" ? "Sin cuenta (boleto)" : `Sin cuenta (${b.fareCategory})`,
      folio: b.ticketCode ?? `BOL-${b.id.slice(0, 6).toUpperCase()}`,
      amountCents: -Money.fromPesos(b.refundedAmount ?? "0").cents,
      createdAt: b.cancelledAt ?? b.createdAt,
    })),
  ];

  items.sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime());
  return items.slice(0, 25);
}

async function toView(db: Db, row: ShiftRow, includeDetails = false): Promise<CashShiftView> {
  const cut = computeCashCut(await movementsOf(db, row.id));
  const countedCashCents = row.countedCash !== null ? Money.fromPesos(row.countedCash).cents : null;
  const differenceCents = countedCashCents !== null ? countedCashCents - cut.total.cents : null;

  const [balanceSales, recentMovements] = includeDetails
    ? await Promise.all([
        balanceSalesOf(db, row.adminId, row.openedAt, row.closedAt),
        recentMovementsOf(db, row.id),
      ])
    : [undefined, undefined];

  return {
    id: row.id,
    dockName: row.dock.name,
    deviceName: row.device.name,
    openedAt: row.openedAt,
    closedAt: row.closedAt,
    cut,
    balanceSales,
    countedCashCents,
    differenceCents,
    differenceNote: row.differenceNote,
    recentMovements,
  };
}

export class PrismaCashShiftRepository implements CashShiftRepository, DayDashboardReader {
  constructor(private readonly db: PrismaClient = prisma) {}

  async findOpenShift(adminId: string): Promise<CashShiftView | null> {
    const row = await this.db.cashShift.findFirst({
      where: { adminId, closedAt: null },
      select: shiftSelect,
    });
    return row ? toView(this.db, row, true) : null;
  }

  async findLastClosedShift(adminId: string): Promise<CashShiftView | null> {
    const row = await this.db.cashShift.findFirst({
      where: { adminId, closedAt: { not: null } },
      orderBy: { closedAt: "desc" },
      select: shiftSelect,
    });
    return row ? toView(this.db, row, false) : null;
  }

  async closeOpenShift(params: {
    adminId: string;
    deviceId: string | null;
    closedAt: Date;
    countedCashCents?: number | null;
    differenceNote?: string | null;
  }): Promise<CashShiftView | null> {
    return this.db.$transaction(async (tx) => {
      const locked = await tx.$queryRaw<Array<{ id: string }>>`
        SELECT id FROM cash_shifts
        WHERE admin_id = ${params.adminId}::uuid AND closed_at IS NULL
        FOR UPDATE`;
      if (locked.length === 0) return null;
      const shiftId = locked[0].id;

      const cut = computeCashCut(await movementsOf(tx, shiftId));
      const countedCents =
        params.countedCashCents !== undefined && params.countedCashCents !== null
          ? params.countedCashCents
          : cut.total.cents;
      const differenceCents = countedCents - cut.total.cents;
      const differenceNote = params.differenceNote?.trim() || null;

      if (differenceCents !== 0 && !differenceNote) {
        throw new DomainError(
          "DIFFERENCE_NOTE_REQUIRED",
          "Explica la diferencia entre el efectivo esperado y el contado antes de cerrar el turno.",
        );
      }

      const row = await tx.cashShift.update({
        where: { id: shiftId },
        data: {
          closedAt: params.closedAt,
          cashTotal: cut.total.toDecimalString(),
          countedCash: Money.fromCents(countedCents).toDecimalString(),
          differenceNote,
        },
        select: shiftSelect,
      });
      await tx.auditLog.create({
        data: auditLogData({
          userId: params.adminId,
          deviceId: params.deviceId,
          action: "CASH_SHIFT_CLOSED",
          entity: "cash_shifts",
          entityId: shiftId,
          details: {
            cashTopUpsCents: cut.cashTopUps.amount.cents,
            ticketSalesCents: cut.ticketSales.amount.cents,
            cashRefundsCents: cut.cashRefunds.amount.cents,
            totalCents: cut.total.cents,
            countedCashCents: countedCents,
            differenceCents,
            differenceNote,
            closedAt: params.closedAt.toISOString(),
          },
        }),
      });
      return {
        id: row.id,
        dockName: row.dock.name,
        deviceName: row.device.name,
        openedAt: row.openedAt,
        closedAt: row.closedAt,
        cut,
        countedCashCents: countedCents,
        differenceCents,
        differenceNote,
      };
    });
  }

  async readDay(from: Date, toExclusive: Date): Promise<DockDayRow[]> {
    const rows = await this.db.$queryRaw<
      Array<{ id: string; name: string; passengers: bigint; revenue: string; trips: bigint }>
    >`
      SELECT d.id, d.name,
        (SELECT count(*) FROM boardings b JOIN departures dep ON dep.id = b.departure_id
          WHERE dep.origin_dock_id = d.id AND b.status = 'BOARDED'
            AND b.created_at >= ${from} AND b.created_at < ${toExclusive}) AS passengers,
        (
          (SELECT coalesce(sum(b.amount_charged), 0) FROM boardings b
            JOIN departures dep ON dep.id = b.departure_id
            WHERE dep.origin_dock_id = d.id AND b.status <> 'REASSIGNED'
              AND b.created_at >= ${from} AND b.created_at < ${toExclusive})
          -
          (SELECT coalesce(sum(b.refunded_amount), 0) FROM boardings b
            JOIN departures dep ON dep.id = b.departure_id
            WHERE dep.origin_dock_id = d.id AND b.status = 'CANCELLED'
              AND b.refund_method IN ('BALANCE', 'CASH')
              AND b.cancelled_at >= ${from} AND b.cancelled_at < ${toExclusive})
        )::text AS revenue,
        (SELECT count(*) FROM departures dep
          WHERE dep.origin_dock_id = d.id
            AND dep.departed_at >= ${from} AND dep.departed_at < ${toExclusive}) AS trips
      FROM docks d
      ORDER BY d.name`;
    return rows.map((r) => ({
      dockId: r.id,
      dockName: r.name,
      passengers: Number(r.passengers),
      revenueCents: Money.fromPesos(r.revenue).cents,
      trips: Number(r.trips),
    }));
  }
}
