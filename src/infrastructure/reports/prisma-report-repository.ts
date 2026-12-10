import type {
  ReportCategoryRow,
  ReportDayRow,
  ReportDockRow,
  ReportPeriodTotals,
  ReportRepository,
  ReportSnapshot,
  ReportVehicleTypeRow,
} from "@/application/reports/ports";
import {
  computeAverageOccupancyPercent,
  computeReportRevenueBreakdown,
  formatHourRange,
  type HourlyBucket,
} from "@/domain/reports/report-metrics";
import { Money } from "@/domain/shared/money";
import { Prisma, type PrismaClient } from "@/generated/prisma/client";
import { prisma } from "@/infrastructure/db/prisma";

const CATEGORY_LABELS: Record<string, string> = {
  GENERAL: "General",
  STUDENT: "Estudiante",
  INAPAM: "INAPAM",
  PEDESTRIAN: "Peatón (transbordador)",
  VEHICLE: "Vehículo (transbordador)",
};

const dayLabelFormat = new Intl.DateTimeFormat("es-MX", {
  timeZone: "UTC",
  weekday: "short",
  day: "numeric",
  month: "short",
});

function formatDayLabel(dateKey: string): string {
  const [y, m, d] = dateKey.split("-").map(Number);
  return dayLabelFormat.format(new Date(Date.UTC(y, m - 1, d)));
}

export class PrismaReportRepository implements ReportRepository {
  constructor(private readonly db: PrismaClient = prisma) {}

  async listDocks(): Promise<Array<{ id: string; code: string; name: string }>> {
    return this.db.dock.findMany({
      orderBy: { name: "asc" },
      select: { id: true, code: true, name: true },
    });
  }

  async readTotals(
    from: Date,
    toExclusive: Date,
    dockId: string | null,
  ): Promise<ReportPeriodTotals> {
    const dockFilterDep = dockId
      ? Prisma.sql`AND dep.origin_dock_id = ${dockId}::uuid`
      : Prisma.empty;
    const dockFilterShift = dockId ? Prisma.sql`AND cs.dock_id = ${dockId}::uuid` : Prisma.empty;

    const [boardingAgg, tripAgg, cashTopUpAgg, onlineTopUpAgg, refundAgg] = await Promise.all([
      this.db.$queryRaw<
        Array<{
          passengers: bigint;
          vehicles: bigint;
          balance_gross: string;
          cash_gross: string;
        }>
      >`
        SELECT
          count(*) FILTER (WHERE b.status = 'BOARDED') AS passengers,
          count(*) FILTER (WHERE b.status = 'BOARDED' AND b.vehicle_id IS NOT NULL) AS vehicles,
          coalesce(sum(b.amount_charged) FILTER (WHERE s.payment_method = 'BALANCE'), 0)::text AS balance_gross,
          coalesce(sum(b.amount_charged) FILTER (WHERE s.payment_method = 'CASH'), 0)::text AS cash_gross
        FROM boardings b
        JOIN sales s ON s.id = b.sale_id
        JOIN departures dep ON dep.id = b.departure_id
        WHERE b.status <> 'REASSIGNED'
          AND b.created_at >= ${from}
          AND b.created_at < ${toExclusive}
          ${dockFilterDep}
      `,
      this.db.$queryRaw<
        Array<{
          completed: bigint;
          cancelled: bigint;
          occupied_sum: bigint;
          capacity_sum: bigint;
          avg_minutes: number | null;
        }>
      >`
        SELECT
          count(*) FILTER (WHERE dep.status IN ('IN_TRANSIT', 'FINISHED')) AS completed,
          count(*) FILTER (WHERE dep.status = 'CANCELLED') AS cancelled,
          coalesce(sum(dep.occupied_seats) FILTER (WHERE dep.status IN ('BOARDING_CLOSED', 'IN_TRANSIT', 'FINISHED')), 0) AS occupied_sum,
          coalesce(sum(dep.passenger_capacity) FILTER (WHERE dep.status IN ('BOARDING_CLOSED', 'IN_TRANSIT', 'FINISHED')), 0) AS capacity_sum,
          avg(EXTRACT(EPOCH FROM (dep.arrived_at - dep.departed_at)) / 60.0)
            FILTER (WHERE dep.status = 'FINISHED' AND dep.departed_at IS NOT NULL AND dep.arrived_at IS NOT NULL) AS avg_minutes
        FROM departures dep
        WHERE dep.created_at >= ${from}
          AND dep.created_at < ${toExclusive}
          ${dockFilterDep}
      `,
      this.db.$queryRaw<Array<{ total: string }>>`
        SELECT coalesce(sum(wt.amount), 0)::text AS total
        FROM wallet_transactions wt
        LEFT JOIN cash_shifts cs ON cs.id = wt.cash_shift_id
        WHERE wt.type = 'TOPUP_CASH'
          AND wt.created_at >= ${from}
          AND wt.created_at < ${toExclusive}
          ${dockFilterShift}
      `,
      this.db.$queryRaw<Array<{ total: string }>>`
        SELECT coalesce(sum(wt.amount), 0)::text AS total
        FROM wallet_transactions wt
        WHERE wt.type = 'TOPUP_ONLINE'
          AND wt.created_at >= ${from}
          AND wt.created_at < ${toExclusive}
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
        JOIN departures dep ON dep.id = b.departure_id
        WHERE b.status = 'CANCELLED'
          AND b.cancelled_at >= ${from}
          AND b.cancelled_at < ${toExclusive}
          ${dockFilterDep}
      `,
    ]);

    const b = boardingAgg[0];
    const t = tripAgg[0];
    const r = refundAgg[0];

    return {
      passengers: Number(b?.passengers ?? 0),
      vehicles: Number(b?.vehicles ?? 0),
      balanceGrossRevenueCents: Money.fromPesos(b?.balance_gross ?? "0").cents,
      cashTicketGrossRevenueCents: Money.fromPesos(b?.cash_gross ?? "0").cents,
      balanceRefundsCents: Money.fromPesos(r?.balance_refunds ?? "0").cents,
      cashRefundsCents: Money.fromPesos(r?.cash_refunds ?? "0").cents,
      pendingCashRefundsCount: Number(r?.pending_cash_n ?? 0),
      pendingCashRefundsCents: Money.fromPesos(r?.pending_cash_total ?? "0").cents,
      cancelledWithoutRefundCount: Number(r?.no_refund_n ?? 0),
      cancelledWithoutRefundCents: Money.fromPesos(r?.no_refund_total ?? "0").cents,
      onlineTopUpCents: Money.fromPesos(onlineTopUpAgg[0]?.total ?? "0").cents,
      cashTopUpCents: Money.fromPesos(cashTopUpAgg[0]?.total ?? "0").cents,
      tripsCompleted: Number(t?.completed ?? 0),
      tripsCancelled: Number(t?.cancelled ?? 0),
      totalOccupiedSeats: Number(t?.occupied_sum ?? 0),
      totalSeatCapacity: Number(t?.capacity_sum ?? 0),
      avgCrossingMinutes:
        t?.avg_minutes !== null && t?.avg_minutes !== undefined
          ? Math.max(1, Math.round(Number(t.avg_minutes)))
          : null,
    };
  }

  async readSnapshot(
    from: Date,
    toExclusive: Date,
    dockId: string | null,
  ): Promise<ReportSnapshot> {
    const dockFilterDep = dockId
      ? Prisma.sql`AND dep.origin_dock_id = ${dockId}::uuid`
      : Prisma.empty;
    const dockFilterShift = dockId ? Prisma.sql`AND cs.dock_id = ${dockId}::uuid` : Prisma.empty;
    const dockFilterDocks = dockId ? Prisma.sql`WHERE d.id = ${dockId}::uuid` : Prisma.empty;

    const [
      totals,
      categoryRows,
      vehicleRows,
      dayBoardingRows,
      dayRefundRows,
      dayTripRows,
      dayCashTopUpRows,
      dayOnlineRows,
      hourRows,
      dockRows,
    ] = await Promise.all([
      this.readTotals(from, toExclusive, dockId),
      this.db.$queryRaw<Array<{ category: string; n: bigint; total: string }>>`
        SELECT b.fare_category::text AS category,
               count(*) AS n,
               coalesce(sum(b.amount_charged), 0)::text AS total
        FROM boardings b
        JOIN departures dep ON dep.id = b.departure_id
        WHERE b.status = 'BOARDED'
          AND b.created_at >= ${from}
          AND b.created_at < ${toExclusive}
          ${dockFilterDep}
        GROUP BY b.fare_category
        ORDER BY count(*) DESC
      `,
      this.db.$queryRaw<Array<{ name: string; n: bigint; total: string }>>`
        SELECT vt.name,
               count(*) AS n,
               coalesce(sum(b.amount_charged), 0)::text AS total
        FROM boardings b
        JOIN departures dep ON dep.id = b.departure_id
        JOIN vehicles v ON v.id = b.vehicle_id
        JOIN vehicle_types vt ON vt.id = v.vehicle_type_id
        WHERE b.status = 'BOARDED'
          AND b.created_at >= ${from}
          AND b.created_at < ${toExclusive}
          ${dockFilterDep}
        GROUP BY vt.name
        ORDER BY count(*) DESC
      `,
      this.db.$queryRaw<
        Array<{
          date_key: string;
          passengers: bigint;
          tickets_sold: bigint;
          balance_gross: string;
          cash_gross: string;
        }>
      >`
        SELECT to_char(b.created_at AT TIME ZONE 'America/Mexico_City', 'YYYY-MM-DD') AS date_key,
               count(*) FILTER (WHERE b.status = 'BOARDED') AS passengers,
               count(*) AS tickets_sold,
               coalesce(sum(b.amount_charged) FILTER (WHERE s.payment_method = 'BALANCE'), 0)::text AS balance_gross,
               coalesce(sum(b.amount_charged) FILTER (WHERE s.payment_method = 'CASH'), 0)::text AS cash_gross
        FROM boardings b
        JOIN sales s ON s.id = b.sale_id
        JOIN departures dep ON dep.id = b.departure_id
        WHERE b.status <> 'REASSIGNED'
          AND b.created_at >= ${from}
          AND b.created_at < ${toExclusive}
          ${dockFilterDep}
        GROUP BY 1
        ORDER BY 1 ASC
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
          AND b.cancelled_at >= ${from}
          AND b.cancelled_at < ${toExclusive}
          ${dockFilterDep}
        GROUP BY 1
        ORDER BY 1 ASC
      `,
      this.db.$queryRaw<
        Array<{
          date_key: string;
          trips: bigint;
          cancelled: bigint;
          occupied_sum: bigint;
          capacity_sum: bigint;
        }>
      >`
        SELECT to_char(dep.created_at AT TIME ZONE 'America/Mexico_City', 'YYYY-MM-DD') AS date_key,
               count(*) FILTER (WHERE dep.status IN ('IN_TRANSIT', 'FINISHED')) AS trips,
               count(*) FILTER (WHERE dep.status = 'CANCELLED') AS cancelled,
               coalesce(sum(dep.occupied_seats) FILTER (WHERE dep.status IN ('BOARDING_CLOSED', 'IN_TRANSIT', 'FINISHED')), 0) AS occupied_sum,
               coalesce(sum(dep.passenger_capacity) FILTER (WHERE dep.status IN ('BOARDING_CLOSED', 'IN_TRANSIT', 'FINISHED')), 0) AS capacity_sum
        FROM departures dep
        WHERE dep.created_at >= ${from}
          AND dep.created_at < ${toExclusive}
          ${dockFilterDep}
        GROUP BY 1
        ORDER BY 1 ASC
      `,
      this.db.$queryRaw<Array<{ date_key: string; total: string }>>`
        SELECT to_char(wt.created_at AT TIME ZONE 'America/Mexico_City', 'YYYY-MM-DD') AS date_key,
               coalesce(sum(wt.amount), 0)::text AS total
        FROM wallet_transactions wt
        LEFT JOIN cash_shifts cs ON cs.id = wt.cash_shift_id
        WHERE wt.type = 'TOPUP_CASH'
          AND wt.created_at >= ${from}
          AND wt.created_at < ${toExclusive}
          ${dockFilterShift}
        GROUP BY 1
      `,
      this.db.$queryRaw<Array<{ date_key: string; total: string }>>`
        SELECT to_char(wt.created_at AT TIME ZONE 'America/Mexico_City', 'YYYY-MM-DD') AS date_key,
               coalesce(sum(wt.amount), 0)::text AS total
        FROM wallet_transactions wt
        WHERE wt.type = 'TOPUP_ONLINE'
          AND wt.created_at >= ${from}
          AND wt.created_at < ${toExclusive}
        GROUP BY 1
      `,
      this.db.$queryRaw<Array<{ hour: number; passengers: bigint; trips: bigint }>>`
        SELECT EXTRACT(HOUR FROM (b.created_at AT TIME ZONE 'America/Mexico_City'))::int AS hour,
               count(*) AS passengers,
               count(DISTINCT b.departure_id) AS trips
        FROM boardings b
        JOIN departures dep ON dep.id = b.departure_id
        WHERE b.status = 'BOARDED'
          AND b.created_at >= ${from}
          AND b.created_at < ${toExclusive}
          ${dockFilterDep}
        GROUP BY 1
        ORDER BY 1 ASC
      `,
      this.db.$queryRaw<
        Array<{ id: string; name: string; passengers: bigint; trips: bigint; revenue: string }>
      >`
        SELECT d.id,
               d.name,
               (SELECT count(*) FROM boardings b JOIN departures dep ON dep.id = b.departure_id
                 WHERE dep.origin_dock_id = d.id AND b.status = 'BOARDED'
                   AND b.created_at >= ${from} AND b.created_at < ${toExclusive}) AS passengers,
               (SELECT count(*) FROM departures dep
                 WHERE dep.origin_dock_id = d.id AND dep.status IN ('IN_TRANSIT', 'FINISHED')
                   AND dep.created_at >= ${from} AND dep.created_at < ${toExclusive}) AS trips,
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
               )::text AS revenue
        FROM docks d
        ${dockFilterDocks}
        ORDER BY d.name ASC
      `,
    ]);

    const byCategory: ReportCategoryRow[] = categoryRows.map((row) => ({
      category: row.category,
      label: CATEGORY_LABELS[row.category] ?? row.category,
      count: Number(row.n),
      revenueCents: Money.fromPesos(row.total).cents,
    }));

    const byVehicleType: ReportVehicleTypeRow[] = vehicleRows.map((row) => ({
      vehicleTypeName: row.name,
      count: Number(row.n),
      revenueCents: Money.fromPesos(row.total).cents,
    }));

    const dayMap = new Map<
      string,
      {
        passengers: number;
        ticketsSold: number;
        balanceGrossCents: number;
        cashGrossCents: number;
        balanceRefundsCents: number;
        cashRefundsCents: number;
        cashTopUpCents: number;
        onlineTopUpCents: number;
        trips: number;
        cancelledTrips: number;
        occupied: number;
        capacity: number;
      }
    >();

    const ensureDay = (dateKey: string) => {
      let entry = dayMap.get(dateKey);
      if (!entry) {
        entry = {
          passengers: 0,
          ticketsSold: 0,
          balanceGrossCents: 0,
          cashGrossCents: 0,
          balanceRefundsCents: 0,
          cashRefundsCents: 0,
          cashTopUpCents: 0,
          onlineTopUpCents: 0,
          trips: 0,
          cancelledTrips: 0,
          occupied: 0,
          capacity: 0,
        };
        dayMap.set(dateKey, entry);
      }
      return entry;
    };

    for (const row of dayBoardingRows) {
      const entry = ensureDay(row.date_key);
      entry.passengers = Number(row.passengers);
      entry.ticketsSold = Number(row.tickets_sold);
      entry.balanceGrossCents = Money.fromPesos(row.balance_gross).cents;
      entry.cashGrossCents = Money.fromPesos(row.cash_gross).cents;
    }
    for (const row of dayRefundRows) {
      const entry = ensureDay(row.date_key);
      entry.balanceRefundsCents = Money.fromPesos(row.balance_refunds).cents;
      entry.cashRefundsCents = Money.fromPesos(row.cash_refunds).cents;
    }
    for (const row of dayTripRows) {
      const entry = ensureDay(row.date_key);
      entry.trips = Number(row.trips);
      entry.cancelledTrips = Number(row.cancelled);
      entry.occupied = Number(row.occupied_sum);
      entry.capacity = Number(row.capacity_sum);
    }
    for (const row of dayCashTopUpRows) {
      const entry = ensureDay(row.date_key);
      entry.cashTopUpCents = Money.fromPesos(row.total).cents;
    }
    for (const row of dayOnlineRows) {
      const entry = ensureDay(row.date_key);
      entry.onlineTopUpCents = Money.fromPesos(row.total).cents;
    }

    const byDay: ReportDayRow[] = Array.from(dayMap.entries())
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([dateKey, d]) => {
        const rev = computeReportRevenueBreakdown({
          balanceGrossCents: d.balanceGrossCents,
          cashGrossCents: d.cashGrossCents,
          balanceRefundsCents: d.balanceRefundsCents,
          cashRefundsCents: d.cashRefundsCents,
        });
        return {
          dateKey,
          label: formatDayLabel(dateKey),
          passengers: d.passengers,
          ticketsSold: d.ticketsSold,
          balanceCents: rev.balanceNetCents,
          cashCents: rev.cashNetCents,
          grossRevenueCents: rev.grossRevenueCents,
          refundsCents: rev.refundsCents,
          balanceRefundsCents: d.balanceRefundsCents,
          cashRefundsCents: d.cashRefundsCents,
          cashTopUpCents: d.cashTopUpCents,
          onlineTopUpCents: d.onlineTopUpCents,
          totalRevenueCents: rev.netRevenueCents,
          trips: d.trips,
          cancelledTrips: d.cancelledTrips,
          avgOccupancyPct: computeAverageOccupancyPercent(d.occupied, d.capacity),
        };
      });

    const hourMap = new Map(hourRows.map((h) => [h.hour, h]));
    const byHour: HourlyBucket[] = Array.from({ length: 24 }, (_, hour) => {
      const found = hourMap.get(hour);
      return {
        hour,
        label: formatHourRange(hour),
        passengers: Number(found?.passengers ?? 0),
        trips: Number(found?.trips ?? 0),
      };
    });

    const byDock: ReportDockRow[] = dockRows.map((row) => ({
      dockId: row.id,
      dockName: row.name,
      passengers: Number(row.passengers),
      trips: Number(row.trips),
      revenueCents: Money.fromPesos(row.revenue).cents,
    }));

    return {
      totals,
      byCategory,
      byVehicleType,
      byDay,
      byHour,
      byDock,
    };
  }
}
