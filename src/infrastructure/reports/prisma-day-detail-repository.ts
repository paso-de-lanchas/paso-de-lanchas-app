import type {
  DayDetailQueryParams,
  DayDetailRepository,
  DaySaleRecord,
  DayTopUpItem,
} from "@/application/reports/day-detail";
import type {
  DayBoardingStatus,
  DayPaymentMethod,
  DayRefundMethod,
  DayTopUpType,
  DayTotalsInput,
  DayVesselKind,
} from "@/domain/reports/day-detail";
import { Money } from "@/domain/shared/money";
import { Prisma, type PrismaClient } from "@/generated/prisma/client";
import { prisma } from "@/infrastructure/db/prisma";

export class PrismaDayDetailRepository implements DayDetailRepository {
  constructor(private readonly db: PrismaClient = prisma) {}

  async listDocks(): Promise<Array<{ id: string; code: string; name: string }>> {
    return this.db.dock.findMany({
      orderBy: { name: "asc" },
      select: { id: true, code: true, name: true },
    });
  }

  async readDayTotals(params: DayDetailQueryParams): Promise<DayTotalsInput> {
    const dockFilterDep = params.dockId
      ? Prisma.sql`AND dep.origin_dock_id = ${params.dockId}::uuid`
      : Prisma.empty;
    const kindFilterDep = params.vesselKind
      ? Prisma.sql`AND dep.vessel_kind = ${params.vesselKind}::vessel_kind`
      : Prisma.empty;
    const paymentFilterSale = params.paymentMethod
      ? Prisma.sql`AND s.payment_method = ${params.paymentMethod}::boarding_payment`
      : Prisma.empty;
    const refundOnlyFilter = params.onlyWithRefund
      ? Prisma.sql`AND EXISTS (
          SELECT 1 FROM boardings b2
          WHERE b2.sale_id = s.id
            AND b2.status = 'CANCELLED'
            AND b2.refund_method IN ('BALANCE', 'CASH')
            AND b2.refunded_amount > 0
        )`
      : Prisma.empty;
    const dockFilterShift = params.dockId
      ? Prisma.sql`AND cs.dock_id = ${params.dockId}::uuid`
      : Prisma.empty;

    const [boardingAgg, refundAgg, cashTopUpAgg, onlineTopUpAgg] = await Promise.all([
      this.db.$queryRaw<
        Array<{
          tickets_sold: bigint;
          balance_gross: string;
          cash_gross: string;
        }>
      >`
        SELECT
          count(*) AS tickets_sold,
          coalesce(sum(b.amount_charged) FILTER (WHERE s.payment_method = 'BALANCE'), 0)::text AS balance_gross,
          coalesce(sum(b.amount_charged) FILTER (WHERE s.payment_method = 'CASH'), 0)::text AS cash_gross
        FROM boardings b
        JOIN sales s ON s.id = b.sale_id
        JOIN departures dep ON dep.id = b.departure_id
        WHERE b.status <> 'REASSIGNED'
          AND b.created_at >= ${params.from}
          AND b.created_at < ${params.toExclusive}
          ${dockFilterDep}
          ${kindFilterDep}
          ${paymentFilterSale}
          ${refundOnlyFilter}
      `,
      this.db.$queryRaw<
        Array<{
          balance_refunds: string;
          cash_refunds: string;
          pending_cash_n: bigint;
          pending_cash_total: string;
          no_refund_n: bigint;
          no_refund_total: string;
        }>
      >`
        SELECT
          coalesce(sum(b.refunded_amount) FILTER (WHERE b.refund_method = 'BALANCE'), 0)::text AS balance_refunds,
          coalesce(sum(b.refunded_amount) FILTER (WHERE b.refund_method = 'CASH'), 0)::text AS cash_refunds,
          count(*) FILTER (WHERE b.refund_method = 'CASH' AND b.refund_cash_shift_id IS NULL) AS pending_cash_n,
          coalesce(sum(b.refunded_amount) FILTER (WHERE b.refund_method = 'CASH' AND b.refund_cash_shift_id IS NULL), 0)::text AS pending_cash_total,
          count(*) FILTER (WHERE b.refund_method = 'NONE') AS no_refund_n,
          coalesce(sum(b.amount_charged) FILTER (WHERE b.refund_method = 'NONE'), 0)::text AS no_refund_total
        FROM boardings b
        JOIN sales s ON s.id = b.sale_id
        JOIN departures dep ON dep.id = b.departure_id
        WHERE b.status = 'CANCELLED'
          AND b.cancelled_at >= ${params.from}
          AND b.cancelled_at < ${params.toExclusive}
          ${dockFilterDep}
          ${kindFilterDep}
          ${paymentFilterSale}
      `,
      this.db.$queryRaw<Array<{ total: string }>>`
        SELECT coalesce(sum(wt.amount), 0)::text AS total
        FROM wallet_transactions wt
        LEFT JOIN cash_shifts cs ON cs.id = wt.cash_shift_id
        WHERE wt.type = 'TOPUP_CASH'
          AND wt.created_at >= ${params.from}
          AND wt.created_at < ${params.toExclusive}
          ${dockFilterShift}
      `,
      params.includeOnlineTopUps
        ? this.db.$queryRaw<Array<{ total: string }>>`
            SELECT coalesce(sum(wt.amount), 0)::text AS total
            FROM wallet_transactions wt
            WHERE wt.type = 'TOPUP_ONLINE'
              AND wt.created_at >= ${params.from}
              AND wt.created_at < ${params.toExclusive}
          `
        : Promise.resolve([{ total: "0" }]),
    ]);

    const b = boardingAgg[0];
    const r = refundAgg[0];

    return {
      ticketsSold: Number(b?.tickets_sold ?? 0),
      balanceGrossCents: Money.fromPesos(b?.balance_gross ?? "0").cents,
      cashGrossCents: Money.fromPesos(b?.cash_gross ?? "0").cents,
      balanceRefundsCents: Money.fromPesos(r?.balance_refunds ?? "0").cents,
      cashRefundsCents: Money.fromPesos(r?.cash_refunds ?? "0").cents,
      pendingCashRefundsCount: Number(r?.pending_cash_n ?? 0),
      pendingCashRefundsCents: Money.fromPesos(r?.pending_cash_total ?? "0").cents,
      cancelledWithoutRefundCount: Number(r?.no_refund_n ?? 0),
      cancelledWithoutRefundCents: Money.fromPesos(r?.no_refund_total ?? "0").cents,
      cashTopUpCents: Money.fromPesos(cashTopUpAgg[0]?.total ?? "0").cents,
      onlineTopUpCents: Money.fromPesos(onlineTopUpAgg[0]?.total ?? "0").cents,
    };
  }

  async listDaySales(
    params: DayDetailQueryParams & { skip: number; take: number },
  ): Promise<{ rows: DaySaleRecord[]; total: number }> {
    const departureWhere: Prisma.DepartureWhereInput = {
      ...(params.dockId ? { originDockId: params.dockId } : {}),
      ...(params.vesselKind ? { vesselKind: params.vesselKind } : {}),
    };

    const boardingMatch: Prisma.BoardingWhereInput = {
      ...(Object.keys(departureWhere).length > 0 ? { departure: departureWhere } : {}),
    };

    const andConditions: Prisma.SaleWhereInput[] = [
      { createdAt: { gte: params.from, lt: params.toExclusive } },
      { boardings: { some: boardingMatch } },
    ];

    if (params.paymentMethod) {
      andConditions.push({ paymentMethod: params.paymentMethod });
    }

    if (params.onlyWithRefund) {
      andConditions.push({
        boardings: {
          some: {
            ...boardingMatch,
            status: "CANCELLED",
            refundMethod: { in: ["BALANCE", "CASH"] },
            refundedAmount: { gt: 0 },
          },
        },
      });
    }

    const where: Prisma.SaleWhereInput = { AND: andConditions };

    const [sales, total] = await Promise.all([
      this.db.sale.findMany({
        where,
        orderBy: [{ createdAt: "desc" }, { id: "desc" }],
        skip: params.skip,
        take: params.take,
        select: {
          id: true,
          createdAt: true,
          paymentMethod: true,
          passenger: { select: { fullName: true } },
          registeredBy: { select: { fullName: true } },
          boardings: {
            orderBy: { seatNumber: "asc" },
            select: {
              id: true,
              ticketCode: true,
              seatNumber: true,
              fareCategory: true,
              status: true,
              amountCharged: true,
              refundedAmount: true,
              refundMethod: true,
              refundCashShiftId: true,
              cancelledAt: true,
              cancelReason: true,
              cancelledBy: { select: { fullName: true } },
              vehicle: {
                select: {
                  brand: true,
                  model: true,
                  plate: true,
                  vehicleType: { select: { name: true } },
                },
              },
              departure: {
                select: {
                  vesselKind: true,
                  vessel: { select: { name: true, code: true } },
                  originDock: { select: { id: true, name: true } },
                  destinationDock: { select: { name: true } },
                },
              },
            },
          },
        },
      }),
      this.db.sale.count({ where }),
    ]);

    const rows: DaySaleRecord[] = sales.map((s) => {
      const firstDep = s.boardings[0]?.departure;
      return {
        id: s.id,
        createdAt: s.createdAt,
        paymentMethod: s.paymentMethod as DayPaymentMethod,
        passengerName: s.passenger?.fullName ?? null,
        registeredByName: s.registeredBy.fullName,
        dockId: firstDep?.originDock.id ?? "",
        dockName: firstDep?.originDock.name ?? "—",
        vesselName: firstDep?.vessel.name ?? "—",
        vesselCode: firstDep?.vessel.code ?? "",
        vesselKind: (firstDep?.vesselKind ?? "BOAT") as DayVesselKind,
        destinationDockName: firstDep?.destinationDock.name ?? "—",
        boardings: s.boardings.map((b) => ({
          id: b.id,
          ticketCode: b.ticketCode,
          seatNumber: b.seatNumber,
          fareCategory: b.fareCategory,
          status: b.status as DayBoardingStatus,
          amountChargedCents: Money.fromPesos(b.amountCharged).cents,
          refundedAmountCents: b.refundedAmount ? Money.fromPesos(b.refundedAmount).cents : 0,
          refundMethod: (b.refundMethod ?? null) as DayRefundMethod | null,
          refundCashShiftId: b.refundCashShiftId,
          cancelledAt: b.cancelledAt,
          cancelledByName: b.cancelledBy?.fullName ?? null,
          cancelReason: b.cancelReason,
          vehicleLabel: b.vehicle ? `${b.vehicle.brand} ${b.vehicle.model}`.trim() : null,
          vehiclePlate: b.vehicle?.plate ?? null,
          vehicleTypeName: b.vehicle?.vehicleType.name ?? null,
        })),
      };
    });

    return { rows, total };
  }

  async listDayTopUps(params: {
    from: Date;
    toExclusive: Date;
    dockId: string | null;
    includeOnlineTopUps: boolean;
    skip: number;
    take: number;
  }): Promise<{ rows: DayTopUpItem[]; total: number }> {
    const where: Prisma.WalletTransactionWhereInput = params.includeOnlineTopUps
      ? {
          createdAt: { gte: params.from, lt: params.toExclusive },
          type: { in: ["TOPUP_CASH", "TOPUP_ONLINE"] },
        }
      : {
          createdAt: { gte: params.from, lt: params.toExclusive },
          type: "TOPUP_CASH",
          ...(params.dockId ? { cashShift: { dockId: params.dockId } } : {}),
        };

    const [rows, total] = await Promise.all([
      this.db.walletTransaction.findMany({
        where,
        orderBy: [{ createdAt: "desc" }, { id: "desc" }],
        skip: params.skip,
        take: params.take,
        select: {
          id: true,
          type: true,
          amount: true,
          createdAt: true,
          wallet: { select: { user: { select: { fullName: true } } } },
          cashShift: { select: { dock: { select: { name: true } } } },
          performedBy: { select: { fullName: true } },
          payment: { select: { providerPaymentId: true } },
        },
      }),
      this.db.walletTransaction.count({ where }),
    ]);

    return {
      total,
      rows: rows.map((row) => {
        const isOnline = row.type === "TOPUP_ONLINE";
        const reference = isOnline
          ? row.payment?.providerPaymentId
            ? `MP-${row.payment.providerPaymentId.slice(-8)}`
            : `ONL-${row.id.slice(0, 6).toUpperCase()}`
          : `REC-${row.id.slice(0, 6).toUpperCase()}`;

        return {
          id: row.id,
          createdAt: row.createdAt,
          passengerName: row.wallet.user.fullName,
          type: row.type as DayTopUpType,
          amountCents: Money.fromPesos(row.amount).cents,
          dockName: row.cashShift?.dock.name ?? null,
          performedByName: row.performedBy?.fullName ?? null,
          reference,
        };
      }),
    };
  }

  async listRecentDays(params: {
    from: Date;
    toExclusive: Date;
    dockId: string | null;
    vesselKind: DayVesselKind | null;
    includeOnlineTopUps: boolean;
  }): Promise<
    Array<{
      dateKey: string;
      ticketsSold: number;
      balanceGrossCents: number;
      cashGrossCents: number;
      balanceRefundsCents: number;
      cashRefundsCents: number;
      cashTopUpCents: number;
      onlineTopUpCents: number;
    }>
  > {
    const dockFilterDep = params.dockId
      ? Prisma.sql`AND dep.origin_dock_id = ${params.dockId}::uuid`
      : Prisma.empty;
    const kindFilterDep = params.vesselKind
      ? Prisma.sql`AND dep.vessel_kind = ${params.vesselKind}::vessel_kind`
      : Prisma.empty;
    const dockFilterShift = params.dockId
      ? Prisma.sql`AND cs.dock_id = ${params.dockId}::uuid`
      : Prisma.empty;

    const [boardingRows, refundRows, cashTopUpRows, onlineTopUpRows] = await Promise.all([
      this.db.$queryRaw<
        Array<{
          date_key: string;
          tickets_sold: bigint;
          balance_gross: string;
          cash_gross: string;
        }>
      >`
        SELECT to_char(b.created_at AT TIME ZONE 'America/Mexico_City', 'YYYY-MM-DD') AS date_key,
               count(*) AS tickets_sold,
               coalesce(sum(b.amount_charged) FILTER (WHERE s.payment_method = 'BALANCE'), 0)::text AS balance_gross,
               coalesce(sum(b.amount_charged) FILTER (WHERE s.payment_method = 'CASH'), 0)::text AS cash_gross
        FROM boardings b
        JOIN sales s ON s.id = b.sale_id
        JOIN departures dep ON dep.id = b.departure_id
        WHERE b.status <> 'REASSIGNED'
          AND b.created_at >= ${params.from}
          AND b.created_at < ${params.toExclusive}
          ${dockFilterDep}
          ${kindFilterDep}
        GROUP BY 1
      `,
      this.db.$queryRaw<
        Array<{
          date_key: string;
          balance_refunds: string;
          cash_refunds: string;
        }>
      >`
        SELECT to_char(b.cancelled_at AT TIME ZONE 'America/Mexico_City', 'YYYY-MM-DD') AS date_key,
               coalesce(sum(b.refunded_amount) FILTER (WHERE b.refund_method = 'BALANCE'), 0)::text AS balance_refunds,
               coalesce(sum(b.refunded_amount) FILTER (WHERE b.refund_method = 'CASH'), 0)::text AS cash_refunds
        FROM boardings b
        JOIN departures dep ON dep.id = b.departure_id
        WHERE b.status = 'CANCELLED'
          AND b.refund_method IN ('BALANCE', 'CASH')
          AND b.cancelled_at >= ${params.from}
          AND b.cancelled_at < ${params.toExclusive}
          ${dockFilterDep}
          ${kindFilterDep}
        GROUP BY 1
      `,
      this.db.$queryRaw<Array<{ date_key: string; total: string }>>`
        SELECT to_char(wt.created_at AT TIME ZONE 'America/Mexico_City', 'YYYY-MM-DD') AS date_key,
               coalesce(sum(wt.amount), 0)::text AS total
        FROM wallet_transactions wt
        LEFT JOIN cash_shifts cs ON cs.id = wt.cash_shift_id
        WHERE wt.type = 'TOPUP_CASH'
          AND wt.created_at >= ${params.from}
          AND wt.created_at < ${params.toExclusive}
          ${dockFilterShift}
        GROUP BY 1
      `,
      params.includeOnlineTopUps
        ? this.db.$queryRaw<Array<{ date_key: string; total: string }>>`
            SELECT to_char(wt.created_at AT TIME ZONE 'America/Mexico_City', 'YYYY-MM-DD') AS date_key,
                   coalesce(sum(wt.amount), 0)::text AS total
            FROM wallet_transactions wt
            WHERE wt.type = 'TOPUP_ONLINE'
              AND wt.created_at >= ${params.from}
              AND wt.created_at < ${params.toExclusive}
            GROUP BY 1
          `
        : Promise.resolve([]),
    ]);

    const dayMap = new Map<
      string,
      {
        ticketsSold: number;
        balanceGrossCents: number;
        cashGrossCents: number;
        balanceRefundsCents: number;
        cashRefundsCents: number;
        cashTopUpCents: number;
        onlineTopUpCents: number;
      }
    >();

    const ensure = (dateKey: string) => {
      let entry = dayMap.get(dateKey);
      if (!entry) {
        entry = {
          ticketsSold: 0,
          balanceGrossCents: 0,
          cashGrossCents: 0,
          balanceRefundsCents: 0,
          cashRefundsCents: 0,
          cashTopUpCents: 0,
          onlineTopUpCents: 0,
        };
        dayMap.set(dateKey, entry);
      }
      return entry;
    };

    for (const row of boardingRows) {
      const e = ensure(row.date_key);
      e.ticketsSold = Number(row.tickets_sold);
      e.balanceGrossCents = Money.fromPesos(row.balance_gross).cents;
      e.cashGrossCents = Money.fromPesos(row.cash_gross).cents;
    }
    for (const row of refundRows) {
      const e = ensure(row.date_key);
      e.balanceRefundsCents = Money.fromPesos(row.balance_refunds).cents;
      e.cashRefundsCents = Money.fromPesos(row.cash_refunds).cents;
    }
    for (const row of cashTopUpRows) {
      const e = ensure(row.date_key);
      e.cashTopUpCents = Money.fromPesos(row.total).cents;
    }
    for (const row of onlineTopUpRows) {
      const e = ensure(row.date_key);
      e.onlineTopUpCents = Money.fromPesos(row.total).cents;
    }

    return Array.from(dayMap.entries())
      .sort(([a], [b]) => b.localeCompare(a))
      .map(([dateKey, d]) => ({ dateKey, ...d }));
  }
}
