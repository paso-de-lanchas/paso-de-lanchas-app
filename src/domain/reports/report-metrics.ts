import { DomainError } from "@/domain/shared/domain-error";

/** México (hora del centro) es UTC-6 todo el año desde 2022. */
const MEXICO_OFFSET_MS = 6 * 60 * 60 * 1000;
const DAY_MS = 24 * 60 * 60 * 1000;
const MAX_RANGE_DAYS = 366;

export type ReportPreset = "today" | "7d" | "month" | "custom";

export interface ResolvedReportRange {
  preset: ReportPreset;
  from: Date;
  toExclusive: Date;
  prevFrom: Date;
  prevToExclusive: Date;
  fromDateKey: string;
  toDateKey: string;
  daysCount: number;
  label: string;
}

const DATE_KEY_RE = /^(\d{4})-(\d{2})-(\d{2})$/;

function parseDateKeyUtcMs(key: string): number {
  const match = DATE_KEY_RE.exec(key);
  if (!match) {
    throw new DomainError("INVALID_DATE_RANGE", "El formato de fecha debe ser AAAA-MM-DD.");
  }
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  const utcMs = Date.UTC(year, month - 1, day);
  const check = new Date(utcMs);
  if (
    check.getUTCFullYear() !== year ||
    check.getUTCMonth() !== month - 1 ||
    check.getUTCDate() !== day
  ) {
    throw new DomainError("INVALID_DATE_RANGE", "La fecha indicada no existe en el calendario.");
  }
  return utcMs;
}

function mexicoTodayUtcMs(now: Date): number {
  const local = new Date(now.getTime() - MEXICO_OFFSET_MS);
  return Date.UTC(local.getUTCFullYear(), local.getUTCMonth(), local.getUTCDate());
}

function formatDateKey(utcMs: number): string {
  return new Date(utcMs).toISOString().slice(0, 10);
}

/**
 * Resuelve el rango de fechas del reporte en hora de México [from, toExclusive) y su periodo
 * anterior equivalente para comparación.
 */
export function resolveMexicoDateRange(input: {
  preset: ReportPreset;
  from?: string;
  to?: string;
  now: Date;
}): ResolvedReportRange {
  const todayUtcMs = mexicoTodayUtcMs(input.now);
  let startLocalMs: number;
  let endInclusiveLocalMs: number;
  let label: string;

  if (input.preset === "today") {
    startLocalMs = todayUtcMs;
    endInclusiveLocalMs = todayUtcMs;
    label = "Hoy";
  } else if (input.preset === "7d") {
    startLocalMs = todayUtcMs - 6 * DAY_MS;
    endInclusiveLocalMs = todayUtcMs;
    label = "Últimos 7 días";
  } else if (input.preset === "month") {
    const localToday = new Date(todayUtcMs);
    startLocalMs = Date.UTC(localToday.getUTCFullYear(), localToday.getUTCMonth(), 1);
    endInclusiveLocalMs = todayUtcMs;
    label = "Este mes";
  } else {
    if (!input.from || !input.to) {
      throw new DomainError(
        "INVALID_DATE_RANGE",
        "Indica la fecha de inicio y de fin para el periodo personalizado.",
      );
    }
    startLocalMs = parseDateKeyUtcMs(input.from);
    endInclusiveLocalMs = parseDateKeyUtcMs(input.to);
    if (startLocalMs > endInclusiveLocalMs) {
      throw new DomainError(
        "INVALID_DATE_RANGE",
        "La fecha inicial no puede ser posterior a la fecha final.",
      );
    }
    label = `${input.from} a ${input.to}`;
  }

  const daysCount = Math.round((endInclusiveLocalMs - startLocalMs) / DAY_MS) + 1;
  if (daysCount > MAX_RANGE_DAYS) {
    throw new DomainError(
      "DATE_RANGE_TOO_LARGE",
      `El rango máximo permitido es de ${MAX_RANGE_DAYS} días.`,
    );
  }

  const from = new Date(startLocalMs + MEXICO_OFFSET_MS);
  const toExclusive = new Date(endInclusiveLocalMs + DAY_MS + MEXICO_OFFSET_MS);
  const spanMs = daysCount * DAY_MS;
  const prevFrom = new Date(from.getTime() - spanMs);
  const prevToExclusive = from;

  return {
    preset: input.preset,
    from,
    toExclusive,
    prevFrom,
    prevToExclusive,
    fromDateKey: formatDateKey(startLocalMs),
    toDateKey: formatDateKey(endInclusiveLocalMs),
    daysCount,
    label,
  };
}

/** Variación porcentual respecto al periodo anterior (redondeada a 1 decimal). */
export function computeDeltaPercent(current: number, previous: number): number | null {
  if (previous === 0) {
    return current === 0 ? null : 100;
  }
  const raw = ((current - previous) / previous) * 100;
  return Math.round(raw * 10) / 10;
}

/** Ocupación promedio (0–100 %) evitando división por cero. */
export function computeAverageOccupancyPercent(occupied: number, capacity: number): number {
  if (capacity <= 0 || occupied <= 0) return 0;
  return Math.min(100, Math.round((occupied / capacity) * 100));
}

export interface HourlyBucket {
  hour: number;
  label: string;
  passengers: number;
  trips: number;
}

export function formatHourRange(hour: number): string {
  const start = String(hour).padStart(2, "0");
  const end = String((hour + 1) % 24).padStart(2, "0");
  return `${start}:00 – ${end}:00`;
}

/** Devuelve las N horas con mayor volumen de pasajeros (excluyendo horas en 0). */
export function computePeakHours(hourly: HourlyBucket[], limit = 5): HourlyBucket[] {
  return [...hourly]
    .filter((h) => h.passengers > 0)
    .sort((a, b) => b.passengers - a.passengers || a.hour - b.hour)
    .slice(0, limit);
}

export interface ReportRevenueBreakdownInput {
  balanceGrossCents: number;
  cashGrossCents: number;
  balanceRefundsCents: number;
  cashRefundsCents: number;
}

export interface ReportRevenueBreakdown {
  grossRevenueCents: number;
  refundsCents: number;
  netRevenueCents: number;
  balanceNetCents: number;
  cashNetCents: number;
}

/**
 * Calcula ingreso bruto, devoluciones reales (saldo + efectivo) e ingreso neto del periodo
 * o de un día. Los boletos cancelados sin devolución (`NONE`) permanecen en el bruto y no
 * suman a devoluciones, por lo que quedan reflejados en el ingreso neto.
 */
export function computeReportRevenueBreakdown(
  input: ReportRevenueBreakdownInput,
): ReportRevenueBreakdown {
  const grossRevenueCents = input.balanceGrossCents + input.cashGrossCents;
  const refundsCents = input.balanceRefundsCents + input.cashRefundsCents;
  const balanceNetCents = input.balanceGrossCents - input.balanceRefundsCents;
  const cashNetCents = input.cashGrossCents - input.cashRefundsCents;
  const netRevenueCents = grossRevenueCents - refundsCents;

  return {
    grossRevenueCents,
    refundsCents,
    netRevenueCents,
    balanceNetCents,
    cashNetCents,
  };
}
