import type {
  CashShiftRepository,
  CashShiftView,
  DayDashboardReader,
  DockDayRow,
} from "@/application/cash/ports";
import { computeCashCut, type CashCutMovements } from "@/domain/cash/cash-cut";
import { Money } from "@/domain/shared/money";
import type { Prisma, PrismaClient } from "@/generated/prisma/client";
import { auditLogData } from "@/infrastructure/audit/prisma-audit-logger";
import { prisma } from "@/infrastructure/db/prisma";

type Db = PrismaClient | Prisma.TransactionClient;
type ShiftRow = { id: string; openedAt: Date; closedAt: Date | null; dock: { name: string } };

const shiftSelect = {
  id: true,
  openedAt: true,
  closedAt: true,
  dock: { select: { name: true } },
} as const;

/**
 * Movimientos en efectivo del turno, siempre calculados con la base:
 * - recargas: `wallet_transactions` TOPUP_CASH del turno;
 * - boletos: abordajes de ventas en efectivo del turno (cualquier estado);
 * - devoluciones: de esos boletos, los cancelados (se devolvió el efectivo).
 */
async function movementsOf(db: Db, shiftId: string): Promise<CashCutMovements> {
  const [topUps] = await db.$queryRaw<Array<{ n: bigint; total: string }>>`
    SELECT count(*) AS n, coalesce(sum(amount), 0)::text AS total
    FROM wallet_transactions
    WHERE cash_shift_id = ${shiftId}::uuid AND type = 'TOPUP_CASH'`;
  const [tickets] = await db.$queryRaw<
    Array<{ n: bigint; total: string; refunds_n: bigint; refunds_total: string }>
  >`
    SELECT count(*) AS n,
           coalesce(sum(b.amount_charged), 0)::text AS total,
           count(*) FILTER (WHERE b.status = 'CANCELLED') AS refunds_n,
           coalesce(sum(b.amount_charged) FILTER (WHERE b.status = 'CANCELLED'), 0)::text AS refunds_total
    FROM boardings b
    JOIN sales s ON s.id = b.sale_id
    WHERE s.cash_shift_id = ${shiftId}::uuid AND s.payment_method = 'CASH'`;
  return {
    cashTopUps: { count: Number(topUps.n), amount: Money.fromPesos(topUps.total) },
    ticketSales: { count: Number(tickets.n), amount: Money.fromPesos(tickets.total) },
    cashRefunds: {
      count: Number(tickets.refunds_n),
      amount: Money.fromPesos(tickets.refunds_total),
    },
  };
}

async function toView(db: Db, row: ShiftRow): Promise<CashShiftView> {
  return {
    id: row.id,
    dockName: row.dock.name,
    openedAt: row.openedAt,
    closedAt: row.closedAt,
    cut: computeCashCut(await movementsOf(db, row.id)),
  };
}

export class PrismaCashShiftRepository implements CashShiftRepository, DayDashboardReader {
  constructor(private readonly db: PrismaClient = prisma) {}

  async findOpenShift(adminId: string): Promise<CashShiftView | null> {
    const row = await this.db.cashShift.findFirst({
      where: { adminId, closedAt: null },
      select: shiftSelect,
    });
    return row ? toView(this.db, row) : null;
  }

  async findLastClosedShift(adminId: string): Promise<CashShiftView | null> {
    const row = await this.db.cashShift.findFirst({
      where: { adminId, closedAt: { not: null } },
      orderBy: { closedAt: "desc" },
      select: shiftSelect,
    });
    return row ? toView(this.db, row) : null;
  }

  async closeOpenShift(params: {
    adminId: string;
    deviceId: string | null;
    closedAt: Date;
  }): Promise<CashShiftView | null> {
    return this.db.$transaction(async (tx) => {
      const locked = await tx.$queryRaw<Array<{ id: string }>>`
        SELECT id FROM cash_shifts
        WHERE admin_id = ${params.adminId}::uuid AND closed_at IS NULL
        FOR UPDATE`;
      if (locked.length === 0) return null;
      const shiftId = locked[0].id;

      const cut = computeCashCut(await movementsOf(tx, shiftId));
      const row = await tx.cashShift.update({
        where: { id: shiftId },
        data: { closedAt: params.closedAt, cashTotal: cut.total.toDecimalString() },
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
            closedAt: params.closedAt.toISOString(),
          },
        }),
      });
      return {
        id: row.id,
        dockName: row.dock.name,
        openedAt: row.openedAt,
        closedAt: row.closedAt,
        cut,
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
        (SELECT coalesce(sum(b.amount_charged), 0)::text FROM boardings b
          JOIN departures dep ON dep.id = b.departure_id
          WHERE dep.origin_dock_id = d.id AND b.status = 'BOARDED'
            AND b.created_at >= ${from} AND b.created_at < ${toExclusive}) AS revenue,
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
