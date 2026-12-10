import { z } from "zod";

import { type Clock, systemClock } from "@/application/shared/ports";
import type { StaffArea } from "@/domain/auth/staff-area";
import {
  boardingStatusLabel,
  computeDayTotals,
  computeSaleFinancials,
  type DayBoardingStatus,
  type DayPaymentMethod,
  type DayRefundMethod,
  type DayTopUpType,
  type DayTotalsInput,
  type DayTotalsSummary,
  type DayVesselKind,
  fareCategoryLabel,
  formatFullMexicoDate,
  formatLongDayMonth,
  paymentMethodLabel,
  refundMethodLabel,
  resolveMexicoRecentDaysRange,
  resolveMexicoSingleDayRange,
  summarizeCategories,
  topUpTypeLabel,
  vesselKindLabel,
} from "@/domain/reports/day-detail";
import { DomainError } from "@/domain/shared/domain-error";
import { csvCell } from "@/domain/shared/mask-contact";
import { Money } from "@/domain/shared/money";

export const DAY_DETAIL_PAGE_SIZE = 50;
export const DAY_DETAIL_CSV_MAX_SALES = 5000;
export const ADMIN_INCOME_DAYS = 31;

export type DayDetailTab = "boletos" | "recargas";

export interface DayDetailActor {
  role: "ADMIN" | "SUPERADMIN";
  dockId: string | null;
  area: StaffArea;
}

export interface DayDetailFilters {
  vista: DayDetailTab;
  muelle?: string;
  tipo?: DayVesselKind;
  pago?: DayPaymentMethod;
  devolucion?: boolean;
  pagina: number;
}

export interface DayBoardingItem {
  id: string;
  ticketCode: string | null;
  seatNumber: number;
  fareCategory: string;
  status: DayBoardingStatus;
  amountChargedCents: number;
  refundedAmountCents: number;
  refundMethod: DayRefundMethod | null;
  refundCashShiftId: string | null;
  cancelledAt: Date | null;
  cancelledByName: string | null;
  cancelReason: string | null;
  vehicleLabel: string | null;
  vehiclePlate: string | null;
  vehicleTypeName: string | null;
}

export interface DaySaleRecord {
  id: string;
  createdAt: Date;
  paymentMethod: DayPaymentMethod;
  passengerName: string | null;
  registeredByName: string;
  dockId: string;
  dockName: string;
  vesselName: string;
  vesselCode: string;
  vesselKind: DayVesselKind;
  destinationDockName: string;
  boardings: DayBoardingItem[];
}

export interface DaySaleView extends DaySaleRecord {
  passengerDisplay: string;
  categoriesSummary: string;
  seatNumbersLabel: string;
  ticketCodesLabel: string;
  chargedCents: number;
  refundedCents: number;
  netCents: number;
  hasAnyCancellation: boolean;
  hasRefund: boolean;
  refundedOnAnotherDay: boolean;
  refundMethodSummary: string;
  cancellationSummary: Array<{
    cancelledByName: string | null;
    cancelledAt: Date;
  }>;
}

export interface DayTopUpItem {
  id: string;
  createdAt: Date;
  passengerName: string;
  type: DayTopUpType;
  amountCents: number;
  dockName: string | null;
  performedByName: string | null;
  reference: string;
}

export interface DaySummaryListRow {
  dateKey: string;
  label: string;
  accessibleDateLabel: string;
  ticketsSold: number;
  grossRevenueCents: number;
  refundsCents: number;
  balanceRefundsCents: number;
  cashRefundsCents: number;
  netRevenueCents: number;
  cashTopUpCents: number;
  onlineTopUpCents: number;
  totalTopUpCents: number;
}

export interface DayDetailQueryParams {
  from: Date;
  toExclusive: Date;
  dockId: string | null;
  vesselKind: DayVesselKind | null;
  paymentMethod: DayPaymentMethod | null;
  onlyWithRefund: boolean;
  includeOnlineTopUps: boolean;
}

export interface DayDetailRepository {
  listDocks(): Promise<Array<{ id: string; code: string; name: string }>>;
  readDayTotals(params: DayDetailQueryParams): Promise<DayTotalsInput>;
  listDaySales(
    params: DayDetailQueryParams & { skip: number; take: number },
  ): Promise<{ rows: DaySaleRecord[]; total: number }>;
  listDayTopUps(params: {
    from: Date;
    toExclusive: Date;
    dockId: string | null;
    includeOnlineTopUps: boolean;
    skip: number;
    take: number;
  }): Promise<{ rows: DayTopUpItem[]; total: number }>;
  listRecentDays(params: {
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
  >;
}

export interface DayDetailResult {
  dateKey: string;
  fullDateLabel: string;
  shortDateLabel: string;
  tab: DayDetailTab;
  scope: {
    role: "ADMIN" | "SUPERADMIN";
    dockId: string | null;
    dockName: string;
    area: StaffArea;
    canSelectDock: boolean;
    canSelectVesselKind: boolean;
    includeOnlineTopUps: boolean;
    docks: Array<{ id: string; code: string; name: string }>;
  };
  filters: DayDetailFilters;
  invalid: string[];
  totals: DayTotalsSummary;
  sales: DaySaleView[];
  salesTotal: number;
  topUps: DayTopUpItem[];
  topUpsTotal: number;
  page: number;
  totalPages: number;
}

export interface AdminIncomeDaysResult {
  range: {
    fromDateKey: string;
    toDateKey: string;
    daysCount: number;
  };
  scope: {
    dockId: string;
    dockName: string;
    area: StaffArea;
  };
  totals: {
    ticketsSold: number;
    grossRevenueCents: number;
    refundsCents: number;
    netRevenueCents: number;
    cashTopUpCents: number;
  };
  days: DaySummaryListRow[];
}

const first = (value: unknown) => (Array.isArray(value) ? value[0] : value);

const vistaSchema = z.enum(["boletos", "recargas"]);
const muelleSchema = z.string().uuid();
const tipoSchema = z.enum(["BOAT", "FERRY"]);
const pagoSchema = z.enum(["BALANCE", "CASH"]);
const devolucionSchema = z.enum(["1", "true", "0", "false"]);
const paginaSchema = z.coerce.number().int().min(1).max(10_000);

/**
 * Lee y valida filtros de `searchParams` con Zod. Igual que la bitácora, cualquier filtro
 * inválido se ignora y se reporta en `invalid` para avisar en pantalla sin tronar.
 */
export function parseDayDetailFilters(raw: Record<string, unknown>): {
  filters: DayDetailFilters;
  invalid: string[];
} {
  const filters: DayDetailFilters = {
    vista: "boletos",
    pagina: 1,
  };
  const invalid: string[] = [];

  const rawVista = first(raw.vista);
  if (rawVista !== undefined && rawVista !== "") {
    const parsed = vistaSchema.safeParse(rawVista);
    if (parsed.success) filters.vista = parsed.data;
    else invalid.push("vista");
  }

  const rawMuelle = first(raw.muelle);
  if (rawMuelle !== undefined && rawMuelle !== "" && rawMuelle !== "ALL") {
    const parsed = muelleSchema.safeParse(rawMuelle);
    if (parsed.success) filters.muelle = parsed.data;
    else invalid.push("muelle");
  }

  const rawTipo = first(raw.tipo);
  if (rawTipo !== undefined && rawTipo !== "" && rawTipo !== "ALL") {
    const parsed = tipoSchema.safeParse(rawTipo);
    if (parsed.success) filters.tipo = parsed.data;
    else invalid.push("tipo");
  }

  const rawPago = first(raw.pago);
  if (rawPago !== undefined && rawPago !== "" && rawPago !== "ALL") {
    const parsed = pagoSchema.safeParse(rawPago);
    if (parsed.success) filters.pago = parsed.data;
    else invalid.push("pago");
  }

  const rawDevolucion = first(raw.devolucion);
  if (rawDevolucion !== undefined && rawDevolucion !== "") {
    const parsed = devolucionSchema.safeParse(rawDevolucion);
    if (parsed.success) {
      if (parsed.data === "1" || parsed.data === "true") {
        filters.devolucion = true;
      }
    } else {
      invalid.push("devolucion");
    }
  }

  const rawPagina = first(raw.pagina);
  if (rawPagina !== undefined && rawPagina !== "") {
    const parsed = paginaSchema.safeParse(rawPagina);
    if (parsed.success) filters.pagina = parsed.data;
    else invalid.push("pagina");
  }

  return { filters, invalid };
}

function hydrateSale(record: DaySaleRecord, dateKey: string): DaySaleView {
  const financials = computeSaleFinancials(
    record.boardings.map((b) => ({
      status: b.status,
      amountChargedCents: b.amountChargedCents,
      refundMethod: b.refundMethod,
      refundedAmountCents: b.refundedAmountCents,
      refundCashShiftId: b.refundCashShiftId,
      cancelledAt: b.cancelledAt,
    })),
    dateKey,
  );

  const nonReassigned = record.boardings.filter((b) => b.status !== "REASSIGNED");
  const categoriesSummary = summarizeCategories(
    (nonReassigned.length > 0 ? nonReassigned : record.boardings).map((b) => b.fareCategory),
  );

  const seats = record.boardings.map((b) => `#${b.seatNumber}`);
  const seatNumbersLabel = seats.length > 0 ? seats.join(", ") : "—";

  const codes = record.boardings.map(
    (b) => b.ticketCode ?? `BOL-${b.id.slice(0, 6).toUpperCase()}`,
  );
  const ticketCodesLabel = codes.length > 0 ? codes.join(", ") : "—";

  const cancellationSummary = record.boardings
    .filter(
      (b): b is DayBoardingItem & { cancelledAt: Date } =>
        b.status === "CANCELLED" && b.cancelledAt !== null,
    )
    .map((b) => ({
      cancelledByName: b.cancelledByName,
      cancelledAt: b.cancelledAt,
    }));

  return {
    ...record,
    passengerDisplay: record.passengerName ?? "Venta en taquilla sin cuenta",
    categoriesSummary,
    seatNumbersLabel,
    ticketCodesLabel,
    ...financials,
    cancellationSummary,
  };
}

/**
 * Caso de uso: detalle de compras (boletos) y recargas de un día en hora de México.
 * Aplica RBAC en servidor: un ADMIN solo ve su muelle y su área (si tiene), y nunca recargas en línea.
 */
export function createGetDayDetail(repo: DayDetailRepository) {
  return async function getDayDetail(
    dateKey: string,
    rawSearchParams: Record<string, unknown>,
    actor: DayDetailActor,
    options?: { pageSize?: number },
  ): Promise<DayDetailResult> {
    const range = resolveMexicoSingleDayRange(dateKey);
    const { filters, invalid } = parseDayDetailFilters(rawSearchParams);
    const docks = await repo.listDocks();

    let effectiveDockId: string | null = null;
    let effectiveVesselKind: DayVesselKind | null = null;
    let includeOnlineTopUps = false;

    if (actor.role === "ADMIN") {
      if (!actor.dockId) {
        throw new DomainError(
          "DOCK_REQUIRED",
          "Tu cuenta de administrador no tiene un muelle asignado.",
        );
      }
      effectiveDockId = actor.dockId;
      effectiveVesselKind = actor.area ?? filters.tipo ?? null;
      // En el admin nunca se muestran recargas en línea (solo efectivo de turnos de su muelle).
      includeOnlineTopUps = false;
      // El muelle del admin nunca viene del cliente.
      filters.muelle = undefined;
      if (actor.area) {
        filters.tipo = actor.area;
      }
    } else {
      if (filters.muelle) {
        if (docks.some((d) => d.id === filters.muelle)) {
          effectiveDockId = filters.muelle;
        } else {
          invalid.push("muelle");
          filters.muelle = undefined;
        }
      }
      effectiveVesselKind = filters.tipo ?? null;
      // Recargas en línea no tienen muelle: se muestran cuando se consultan ambos muelles.
      includeOnlineTopUps = effectiveDockId === null;
    }

    const pageSize = options?.pageSize ?? DAY_DETAIL_PAGE_SIZE;
    const page = filters.pagina;
    const skip = (page - 1) * pageSize;

    const queryParams: DayDetailQueryParams = {
      from: range.from,
      toExclusive: range.toExclusive,
      dockId: effectiveDockId,
      vesselKind: effectiveVesselKind,
      paymentMethod: filters.pago ?? null,
      onlyWithRefund: Boolean(filters.devolucion),
      includeOnlineTopUps,
    };

    const [totalsInput, salesPage, topUpsPage] = await Promise.all([
      repo.readDayTotals(queryParams),
      filters.vista === "boletos"
        ? repo.listDaySales({ ...queryParams, skip, take: pageSize })
        : Promise.resolve({ rows: [], total: 0 }),
      filters.vista === "recargas"
        ? repo.listDayTopUps({
            from: range.from,
            toExclusive: range.toExclusive,
            dockId: effectiveDockId,
            includeOnlineTopUps,
            skip,
            take: pageSize,
          })
        : Promise.resolve({ rows: [], total: 0 }),
    ]);

    const totals = computeDayTotals(totalsInput);
    const activeTotal = filters.vista === "boletos" ? salesPage.total : topUpsPage.total;
    const totalPages = Math.max(1, Math.ceil(activeTotal / pageSize));

    const dockName = effectiveDockId
      ? (docks.find((d) => d.id === effectiveDockId)?.name ?? "Muelle asignado")
      : "Ambos muelles";

    return {
      dateKey: range.dateKey,
      fullDateLabel: formatFullMexicoDate(range.dateKey),
      shortDateLabel: formatLongDayMonth(range.dateKey),
      tab: filters.vista,
      scope: {
        role: actor.role,
        dockId: effectiveDockId,
        dockName,
        area: actor.role === "ADMIN" ? actor.area : null,
        canSelectDock: actor.role === "SUPERADMIN",
        canSelectVesselKind: actor.role === "SUPERADMIN" || actor.area === null,
        includeOnlineTopUps,
        docks,
      },
      filters,
      invalid: [...new Set(invalid)],
      totals,
      sales: salesPage.rows.map((r) => hydrateSale(r, range.dateKey)),
      salesTotal: salesPage.total,
      topUps: topUpsPage.rows,
      topUpsTotal: topUpsPage.total,
      page,
      totalPages,
    };
  };
}

const shortDayLabelFormat = new Intl.DateTimeFormat("es-MX", {
  timeZone: "UTC",
  weekday: "short",
  day: "numeric",
  month: "short",
});

function formatShortDayLabel(dateKey: string): string {
  const [y, m, d] = dateKey.split("-").map(Number);
  return shortDayLabelFormat.format(new Date(Date.UTC(y, m - 1, d)));
}

/**
 * Lista los últimos 31 días de ingresos para el Administrador (más reciente arriba),
 * restringida en servidor a su muelle y área, y solo recargas en efectivo de su muelle.
 */
export function createListAdminIncomeDays(repo: DayDetailRepository, clock: Clock = systemClock) {
  return async function listAdminIncomeDays(actor: {
    dockId: string | null;
    area: StaffArea;
  }): Promise<AdminIncomeDaysResult> {
    if (!actor.dockId) {
      throw new DomainError(
        "DOCK_REQUIRED",
        "Tu cuenta de administrador no tiene un muelle asignado.",
      );
    }

    const range = resolveMexicoRecentDaysRange(clock.now(), ADMIN_INCOME_DAYS);
    const [docks, rawDays] = await Promise.all([
      repo.listDocks(),
      repo.listRecentDays({
        from: range.from,
        toExclusive: range.toExclusive,
        dockId: actor.dockId,
        vesselKind: actor.area,
        includeOnlineTopUps: false,
      }),
    ]);

    const dockName = docks.find((d) => d.id === actor.dockId)?.name ?? "Muelle asignado";

    let totalTickets = 0;
    let totalGross = 0;
    let totalRefunds = 0;
    let totalNet = 0;
    let totalCashTopUps = 0;

    const days: DaySummaryListRow[] = [...rawDays]
      .sort((a, b) => b.dateKey.localeCompare(a.dateKey))
      .map((row) => {
        const computed = computeDayTotals({
          balanceGrossCents: row.balanceGrossCents,
          cashGrossCents: row.cashGrossCents,
          balanceRefundsCents: row.balanceRefundsCents,
          cashRefundsCents: row.cashRefundsCents,
          pendingCashRefundsCount: 0,
          pendingCashRefundsCents: 0,
          cancelledWithoutRefundCount: 0,
          cancelledWithoutRefundCents: 0,
          cashTopUpCents: row.cashTopUpCents,
          onlineTopUpCents: 0,
          ticketsSold: row.ticketsSold,
        });

        totalTickets += computed.ticketsSold;
        totalGross += computed.grossRevenueCents;
        totalRefunds += computed.refundsCents;
        totalNet += computed.netRevenueCents;
        totalCashTopUps += computed.cashTopUpCents;

        return {
          dateKey: row.dateKey,
          label: formatShortDayLabel(row.dateKey),
          accessibleDateLabel: formatLongDayMonth(row.dateKey),
          ticketsSold: computed.ticketsSold,
          grossRevenueCents: computed.grossRevenueCents,
          refundsCents: computed.refundsCents,
          balanceRefundsCents: computed.balanceRefundsCents,
          cashRefundsCents: computed.cashRefundsCents,
          netRevenueCents: computed.netRevenueCents,
          cashTopUpCents: computed.cashTopUpCents,
          onlineTopUpCents: 0,
          totalTopUpCents: computed.cashTopUpCents,
        };
      });

    return {
      range: {
        fromDateKey: range.fromDateKey,
        toDateKey: range.toDateKey,
        daysCount: ADMIN_INCOME_DAYS,
      },
      scope: {
        dockId: actor.dockId,
        dockName,
        area: actor.area,
      },
      totals: {
        ticketsSold: totalTickets,
        grossRevenueCents: totalGross,
        refundsCents: totalRefunds,
        netRevenueCents: totalNet,
        cashTopUpCents: totalCashTopUps,
      },
      days,
    };
  };
}

const mexicoTimeFormat = new Intl.DateTimeFormat("es-MX", {
  timeZone: "America/Mexico_City",
  hour: "2-digit",
  minute: "2-digit",
  hour12: false,
});

const mexicoDateTimeFormat = new Intl.DateTimeFormat("es-MX", {
  timeZone: "America/Mexico_City",
  dateStyle: "short",
  timeStyle: "short",
});

/**
 * Construye el CSV del detalle del día respetando filtros y saneando celdas con `csvCell`.
 * - En `boletos`: una línea por boleto (con los datos de su compra y devolución).
 * - En `recargas`: una línea por recarga.
 */
export function buildDayDetailCsv(detail: DayDetailResult): string {
  const lines: string[] = [];

  if (detail.tab === "recargas") {
    lines.push(
      ["Fecha", "Hora", "Pasajero", "Tipo", "Monto (MXN)", "Muelle", "Registró", "Referencia"]
        .map(csvCell)
        .join(","),
    );
    for (const item of detail.topUps) {
      lines.push(
        [
          detail.dateKey,
          mexicoTimeFormat.format(item.createdAt),
          item.passengerName,
          topUpTypeLabel(item.type),
          Money.fromCents(item.amountCents).toDecimalString(),
          item.dockName ?? "—",
          item.performedByName ?? "—",
          item.reference,
        ]
          .map(csvCell)
          .join(","),
      );
    }
  } else {
    lines.push(
      [
        "Fecha",
        "Hora",
        "ID Compra",
        "Código boleto",
        "Pasajero",
        "Muelle",
        "Embarcación",
        "Tipo",
        "Lugar",
        "Categoría",
        "Vehículo",
        "Estado",
        "Forma de pago",
        "Cobrado (MXN)",
        "Devuelto (MXN)",
        "Neto boleto (MXN)",
        "Método devolución",
        "Fecha devolución",
        "Motivo cancelación",
        "Cobró",
        "Canceló",
      ]
        .map(csvCell)
        .join(","),
    );

    for (const sale of detail.sales) {
      for (const b of sale.boardings) {
        const charged = b.status === "REASSIGNED" ? 0 : b.amountChargedCents;
        const refunded =
          b.status === "CANCELLED" && (b.refundMethod === "BALANCE" || b.refundMethod === "CASH")
            ? b.refundedAmountCents
            : 0;
        const net = charged - refunded;
        const vehicleText = b.vehicleLabel
          ? `${b.vehicleTypeName ? `${b.vehicleTypeName} · ` : ""}${b.vehicleLabel}${b.vehiclePlate ? ` (${b.vehiclePlate})` : ""}`
          : "";
        lines.push(
          [
            detail.dateKey,
            mexicoTimeFormat.format(sale.createdAt),
            sale.id.slice(0, 8).toUpperCase(),
            b.ticketCode ?? `BOL-${b.id.slice(0, 6).toUpperCase()}`,
            sale.passengerDisplay,
            sale.dockName,
            sale.vesselName,
            vesselKindLabel(sale.vesselKind),
            b.seatNumber,
            fareCategoryLabel(b.fareCategory),
            vehicleText,
            boardingStatusLabel(b.status),
            paymentMethodLabel(sale.paymentMethod),
            Money.fromCents(charged).toDecimalString(),
            Money.fromCents(refunded).toDecimalString(),
            Money.fromCents(net).toDecimalString(),
            refundMethodLabel(b.refundMethod, b.refundCashShiftId),
            b.cancelledAt ? mexicoDateTimeFormat.format(b.cancelledAt) : "",
            b.cancelReason ?? "",
            sale.registeredByName,
            b.cancelledByName ?? "",
          ]
            .map(csvCell)
            .join(","),
        );
      }
    }
  }

  return `\uFEFF${lines.join("\r\n")}\r\n`;
}
