import type { HourlyBucket, ReportPreset } from "@/domain/reports/report-metrics";

export interface ReportPeriodTotals {
  passengers: number;
  vehicles: number;
  /** Ventas brutas con saldo (QR) en el rango (por fecha de venta, excluyendo REASSIGNED). */
  balanceGrossRevenueCents: number;
  /** Ventas brutas en efectivo en el rango (por fecha de venta, excluyendo REASSIGNED). */
  cashTicketGrossRevenueCents: number;
  /** Devoluciones a saldo (`refund_method = 'BALANCE'`) por `cancelled_at` en el rango. */
  balanceRefundsCents: number;
  /** Devoluciones en efectivo (`refund_method = 'CASH'`) por `cancelled_at` en el rango. */
  cashRefundsCents: number;
  /** Devoluciones en efectivo pendientes de entregar (`refund_cash_shift_id IS NULL`). */
  pendingCashRefundsCount: number;
  pendingCashRefundsCents: number;
  /** Boletos cancelados sin devolución (`refund_method = 'NONE'`) por `cancelled_at` en el rango. */
  cancelledWithoutRefundCount: number;
  cancelledWithoutRefundCents: number;
  onlineTopUpCents: number;
  cashTopUpCents: number;
  tripsCompleted: number;
  tripsCancelled: number;
  totalOccupiedSeats: number;
  totalSeatCapacity: number;
  avgCrossingMinutes: number | null;
}

export interface ReportCategoryRow {
  category: string;
  label: string;
  count: number;
  revenueCents: number;
}

export interface ReportVehicleTypeRow {
  vehicleTypeName: string;
  count: number;
  revenueCents: number;
}

export interface ReportDayRow {
  dateKey: string;
  label: string;
  passengers: number;
  /** Boletos vendidos en el día (por fecha de venta, excluyendo REASSIGNED). */
  ticketsSold?: number;
  /** Ingreso neto con saldo del día (bruto saldo − devoluciones a saldo). */
  balanceCents: number;
  /** Ingreso neto en efectivo del día (bruto efectivo − devoluciones en efectivo). */
  cashCents: number;
  /** Ingreso bruto del día (por fecha de venta, excluyendo REASSIGNED). */
  grossRevenueCents: number;
  /** Devoluciones reales del día (saldo + efectivo, por fecha de devolución). */
  refundsCents: number;
  balanceRefundsCents: number;
  cashRefundsCents: number;
  /** Recargas en efectivo en taquilla del día. */
  cashTopUpCents?: number;
  onlineTopUpCents: number;
  /** Ingreso neto del día (`grossRevenueCents - refundsCents`). */
  totalRevenueCents: number;
  trips: number;
  cancelledTrips: number;
  avgOccupancyPct: number;
}

export interface ReportDockRow {
  dockId: string;
  dockName: string;
  passengers: number;
  trips: number;
  /** Ingreso neto del muelle en el rango (bruto − devoluciones). */
  revenueCents: number;
}

export interface ReportSnapshot {
  totals: ReportPeriodTotals;
  byCategory: ReportCategoryRow[];
  byVehicleType: ReportVehicleTypeRow[];
  byDay: ReportDayRow[];
  byHour: HourlyBucket[];
  byDock: ReportDockRow[];
}

export interface ReportRepository {
  listDocks(): Promise<Array<{ id: string; code: string; name: string }>>;
  readTotals(from: Date, toExclusive: Date, dockId: string | null): Promise<ReportPeriodTotals>;
  readSnapshot(from: Date, toExclusive: Date, dockId: string | null): Promise<ReportSnapshot>;
}

export interface GeneratedReport {
  range: {
    preset: ReportPreset;
    fromDateKey: string;
    toDateKey: string;
    daysCount: number;
    label: string;
  };
  scope: {
    dockId: string | null;
    dockName: string;
    canSelectDock: boolean;
    docks: Array<{ id: string; code: string; name: string }>;
  };
  kpis: {
    passengers: number;
    passengersDeltaPct: number | null;
    vehicles: number;
    vehiclesDeltaPct: number | null;
    /** Ingreso bruto del periodo (ventas por fecha de venta, excluyendo REASSIGNED). */
    grossRevenueCents: number;
    /** Ingreso neto del periodo (`grossRevenueCents - refundsCents`). */
    revenueCents: number;
    revenueDeltaPct: number | null;
    balanceGrossRevenueCents: number;
    cashTicketGrossRevenueCents: number;
    /** Ingreso neto con saldo (bruto saldo − devoluciones a saldo). */
    balanceRevenueCents: number;
    /** Ingreso neto en efectivo (bruto efectivo − devoluciones en efectivo). */
    cashTicketRevenueCents: number;
    onlineTopUpCents: number;
    cashTopUpCents: number;
    /** Devoluciones totales del periodo (saldo + efectivo, por fecha de devolución). */
    refundsCents: number;
    balanceRefundsCents: number;
    cashRefundsCents: number;
    pendingCashRefundsCount: number;
    pendingCashRefundsCents: number;
    cancelledWithoutRefundCount: number;
    cancelledWithoutRefundCents: number;
    tripsCompleted: number;
    tripsDeltaPct: number | null;
    tripsCancelled: number;
    avgOccupancyPct: number;
    avgCrossingMinutes: number | null;
  };
  byCategory: ReportCategoryRow[];
  byVehicleType: ReportVehicleTypeRow[];
  byDay: ReportDayRow[];
  byHour: HourlyBucket[];
  peakHours: HourlyBucket[];
  byDock: ReportDockRow[];
}
