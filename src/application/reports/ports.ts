import type { HourlyBucket, ReportPreset } from "@/domain/reports/report-metrics";

export interface ReportPeriodTotals {
  passengers: number;
  vehicles: number;
  balanceRevenueCents: number;
  cashTicketRevenueCents: number;
  onlineTopUpCents: number;
  cashTopUpCents: number;
  refundsCents: number;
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
  balanceCents: number;
  cashCents: number;
  onlineTopUpCents: number;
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
    revenueCents: number;
    revenueDeltaPct: number | null;
    balanceRevenueCents: number;
    cashTicketRevenueCents: number;
    onlineTopUpCents: number;
    cashTopUpCents: number;
    refundsCents: number;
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
