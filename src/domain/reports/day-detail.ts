import { DomainError } from "@/domain/shared/domain-error";

import { computeReportRevenueBreakdown, type ReportRevenueBreakdown } from "./report-metrics";

/** México (hora del centro) es UTC-6 todo el año desde 2022. */
const MEXICO_OFFSET_MS = 6 * 60 * 60 * 1000;
const DAY_MS = 24 * 60 * 60 * 1000;
const DATE_KEY_RE = /^(\d{4})-(\d{2})-(\d{2})$/;

export type DayPaymentMethod = "BALANCE" | "CASH";
export type DayRefundMethod = "BALANCE" | "CASH" | "NONE";
export type DayBoardingStatus = "BOARDED" | "CANCELLED" | "REASSIGNED";
export type DayTopUpType = "TOPUP_CASH" | "TOPUP_ONLINE";
export type DayVesselKind = "BOAT" | "FERRY";

export interface ResolvedSingleDayRange {
  dateKey: string;
  from: Date;
  toExclusive: Date;
}

/** Valida `YYYY-MM-DD` (fecha real de calendario) y devuelve `[from, toExclusive)` en hora de México. */
export function resolveMexicoSingleDayRange(dateKey: string): ResolvedSingleDayRange {
  const match = DATE_KEY_RE.exec(dateKey);
  if (!match) {
    throw new DomainError("INVALID_DATE", "La fecha debe tener el formato AAAA-MM-DD.");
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
    throw new DomainError("INVALID_DATE", "La fecha indicada no existe en el calendario.");
  }
  return {
    dateKey,
    from: new Date(utcMs + MEXICO_OFFSET_MS),
    toExclusive: new Date(utcMs + DAY_MS + MEXICO_OFFSET_MS),
  };
}

/** Convierte un instante a su clave de fecha `YYYY-MM-DD` en hora de México (UTC-6). */
export function formatMexicoDateKey(date: Date): string {
  const local = new Date(date.getTime() - MEXICO_OFFSET_MS);
  return local.toISOString().slice(0, 10);
}

/** Resuelve el rango de los últimos `days` días en hora de México (incluyendo hoy). */
export function resolveMexicoRecentDaysRange(
  now: Date,
  days = 31,
): { from: Date; toExclusive: Date; fromDateKey: string; toDateKey: string } {
  const local = new Date(now.getTime() - MEXICO_OFFSET_MS);
  const todayUtcMs = Date.UTC(local.getUTCFullYear(), local.getUTCMonth(), local.getUTCDate());
  const startUtcMs = todayUtcMs - (days - 1) * DAY_MS;
  return {
    from: new Date(startUtcMs + MEXICO_OFFSET_MS),
    toExclusive: new Date(todayUtcMs + DAY_MS + MEXICO_OFFSET_MS),
    fromDateKey: new Date(startUtcMs).toISOString().slice(0, 10),
    toDateKey: new Date(todayUtcMs).toISOString().slice(0, 10),
  };
}

const longDayMonthFormat = new Intl.DateTimeFormat("es-MX", {
  timeZone: "UTC",
  day: "numeric",
  month: "long",
});

const fullDateFormat = new Intl.DateTimeFormat("es-MX", {
  timeZone: "UTC",
  weekday: "long",
  day: "numeric",
  month: "long",
  year: "numeric",
});

/** Ej. `"2026-12-10"` → `"10 de diciembre"`. Útil para nombres accesibles ("Ver detalle del 10 de diciembre"). */
export function formatLongDayMonth(dateKey: string): string {
  const match = DATE_KEY_RE.exec(dateKey);
  if (!match) return dateKey;
  const utc = new Date(Date.UTC(Number(match[1]), Number(match[2]) - 1, Number(match[3])));
  return longDayMonthFormat.format(utc);
}

/** Ej. `"2026-12-10"` → `"jueves, 10 de diciembre de 2026"`. */
export function formatFullMexicoDate(dateKey: string): string {
  const match = DATE_KEY_RE.exec(dateKey);
  if (!match) return dateKey;
  const utc = new Date(Date.UTC(Number(match[1]), Number(match[2]) - 1, Number(match[3])));
  return fullDateFormat.format(utc);
}

export function paymentMethodLabel(method: DayPaymentMethod): string {
  return method === "BALANCE" ? "Saldo con QR" : "Efectivo";
}

export function refundMethodLabel(
  method: DayRefundMethod | null,
  refundCashShiftId: string | null,
): string {
  if (method === null) return "—";
  if (method === "BALANCE") return "Saldo";
  if (method === "CASH") {
    return refundCashShiftId ? "Efectivo" : "Efectivo pendiente de entregar";
  }
  return "Sin devolución";
}

export function boardingStatusLabel(status: DayBoardingStatus): string {
  if (status === "BOARDED") return "Abordó";
  if (status === "CANCELLED") return "Cancelado";
  return "Reasignado";
}

const FARE_CATEGORY_LABELS: Record<string, string> = {
  GENERAL: "General",
  STUDENT: "Estudiante",
  INAPAM: "INAPAM",
  PEDESTRIAN: "Peatón",
  VEHICLE: "Vehículo",
};

const FARE_CATEGORY_ORDER = ["GENERAL", "STUDENT", "INAPAM", "PEDESTRIAN", "VEHICLE"];

export function fareCategoryLabel(category: string): string {
  return FARE_CATEGORY_LABELS[category] ?? category;
}

export function vesselKindLabel(kind: DayVesselKind): string {
  return kind === "FERRY" ? "Transbordador" : "Lancha";
}

export function topUpTypeLabel(type: DayTopUpType): string {
  return type === "TOPUP_CASH" ? "Efectivo en taquilla" : "En línea";
}

/** Agrupa categorías de boletos de una compra: ej. `"1 General · 2 Estudiante"`. */
export function summarizeCategories(categories: string[]): string {
  if (categories.length === 0) return "—";
  const counts = new Map<string, number>();
  for (const cat of categories) {
    counts.set(cat, (counts.get(cat) ?? 0) + 1);
  }
  return Array.from(counts.entries())
    .sort(([a], [b]) => {
      const ia = FARE_CATEGORY_ORDER.indexOf(a);
      const ib = FARE_CATEGORY_ORDER.indexOf(b);
      if (ia !== -1 && ib !== -1) return ia - ib;
      if (ia !== -1) return -1;
      if (ib !== -1) return 1;
      return a.localeCompare(b);
    })
    .map(([cat, count]) => `${count} ${fareCategoryLabel(cat)}`)
    .join(" · ");
}

export interface SaleBoardingFinancialInput {
  status: DayBoardingStatus;
  amountChargedCents: number;
  refundMethod: DayRefundMethod | null;
  refundedAmountCents: number;
  refundCashShiftId: string | null;
  cancelledAt: Date | null;
}

export interface SaleFinancialSummary {
  /** Total cobrado de la compra (excluyendo REASSIGNED, igual que Reportes). */
  chargedCents: number;
  /** Total devuelto real de la compra (BALANCE + CASH). */
  refundedCents: number;
  /** Neto de la compra (`chargedCents - refundedCents`). */
  netCents: number;
  hasAnyCancellation: boolean;
  hasRefund: boolean;
  /** true si algún boleto cancelado tiene fecha de devolución distinta al día de la venta. */
  refundedOnAnotherDay: boolean;
  /** Etiqueta resumida del método de devolución de la compra. */
  refundMethodSummary: string;
}

/** Calcula cobrado, devuelto, neto y etiquetas de devolución para una compra. */
export function computeSaleFinancials(
  boardings: SaleBoardingFinancialInput[],
  saleDateKey: string,
): SaleFinancialSummary {
  let chargedCents = 0;
  let refundedCents = 0;
  let hasAnyCancellation = false;
  let hasRefund = false;
  let refundedOnAnotherDay = false;
  const methodLabels = new Set<string>();

  for (const b of boardings) {
    if (b.status !== "REASSIGNED") {
      chargedCents += b.amountChargedCents;
    }
    if (b.status === "CANCELLED") {
      hasAnyCancellation = true;
      methodLabels.add(refundMethodLabel(b.refundMethod, b.refundCashShiftId));
      if (b.refundMethod === "BALANCE" || b.refundMethod === "CASH") {
        refundedCents += b.refundedAmountCents;
        if (b.refundedAmountCents > 0) {
          hasRefund = true;
        }
      }
      if (b.cancelledAt && formatMexicoDateKey(b.cancelledAt) !== saleDateKey) {
        refundedOnAnotherDay = true;
      }
    }
  }

  return {
    chargedCents,
    refundedCents,
    netCents: chargedCents - refundedCents,
    hasAnyCancellation,
    hasRefund,
    refundedOnAnotherDay,
    refundMethodSummary: methodLabels.size > 0 ? Array.from(methodLabels).join(" / ") : "—",
  };
}

export interface DayTotalsInput {
  balanceGrossCents: number;
  cashGrossCents: number;
  balanceRefundsCents: number;
  cashRefundsCents: number;
  pendingCashRefundsCount: number;
  pendingCashRefundsCents: number;
  cancelledWithoutRefundCount: number;
  cancelledWithoutRefundCents: number;
  cashTopUpCents: number;
  onlineTopUpCents: number;
  ticketsSold: number;
}

export interface DayTotalsSummary extends ReportRevenueBreakdown {
  ticketsSold: number;
  balanceGrossCents: number;
  cashGrossCents: number;
  balanceRefundsCents: number;
  cashRefundsCents: number;
  pendingCashRefundsCount: number;
  pendingCashRefundsCents: number;
  cancelledWithoutRefundCount: number;
  cancelledWithoutRefundCents: number;
  cashTopUpCents: number;
  onlineTopUpCents: number;
  totalTopUpCents: number;
}

/**
 * Calcula los totales financieros del día reutilizando la misma regla que `generateReport`
 * (`grossRevenueCents - refundsCents = netRevenueCents`), donde las ventas cuentan por fecha de
 * venta (`created_at`) y las devoluciones por fecha de devolución (`cancelled_at`, ADR 0014).
 */
export function computeDayTotals(input: DayTotalsInput): DayTotalsSummary {
  const breakdown = computeReportRevenueBreakdown({
    balanceGrossCents: input.balanceGrossCents,
    cashGrossCents: input.cashGrossCents,
    balanceRefundsCents: input.balanceRefundsCents,
    cashRefundsCents: input.cashRefundsCents,
  });

  return {
    ...breakdown,
    ticketsSold: input.ticketsSold,
    balanceGrossCents: input.balanceGrossCents,
    cashGrossCents: input.cashGrossCents,
    balanceRefundsCents: input.balanceRefundsCents,
    cashRefundsCents: input.cashRefundsCents,
    pendingCashRefundsCount: input.pendingCashRefundsCount,
    pendingCashRefundsCents: input.pendingCashRefundsCents,
    cancelledWithoutRefundCount: input.cancelledWithoutRefundCount,
    cancelledWithoutRefundCents: input.cancelledWithoutRefundCents,
    cashTopUpCents: input.cashTopUpCents,
    onlineTopUpCents: input.onlineTopUpCents,
    totalTopUpCents: input.cashTopUpCents + input.onlineTopUpCents,
  };
}
