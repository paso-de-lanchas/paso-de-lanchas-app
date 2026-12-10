import { ArrowLeft, Download } from "lucide-react";
import Link from "next/link";

import type {
  DayDetailFilters,
  DayDetailResult,
  DayDetailTab,
} from "@/application/reports/day-detail";
import { ScrollTable } from "@/components/ui/scroll-table";
import { areaLabel } from "@/domain/auth/staff-area";
import { topUpTypeLabel } from "@/domain/reports/day-detail";

import { DaySalesTable, type SerializedDaySale } from "./day-sales-table";

const currency = new Intl.NumberFormat("es-MX", { style: "currency", currency: "MXN" });
const formatPesos = (cents: number) => currency.format(cents / 100);

const timeFormat = new Intl.DateTimeFormat("es-MX", {
  timeZone: "America/Mexico_City",
  hour: "2-digit",
  minute: "2-digit",
  hour12: false,
});

const FIELD_LABELS: Record<string, string> = {
  vista: "pestaña",
  muelle: "muelle",
  tipo: "tipo de embarcación",
  pago: "forma de pago",
  devolucion: "solo con devolución",
  pagina: "página",
};

const selectClass =
  "border-line-strong text-ink focus:border-brand min-h-11 rounded-xl border bg-white px-3 text-sm font-medium outline-none";

function buildQueryParams(
  filters: DayDetailFilters,
  overrides: { vista?: DayDetailTab; pagina?: number } = {},
): URLSearchParams {
  const params = new URLSearchParams();
  const vista = overrides.vista ?? filters.vista;
  if (vista !== "boletos") params.set("vista", vista);
  if (filters.muelle) params.set("muelle", filters.muelle);
  if (filters.tipo) params.set("tipo", filters.tipo);
  if (filters.pago) params.set("pago", filters.pago);
  if (filters.devolucion) params.set("devolucion", "1");
  const pagina = overrides.pagina ?? filters.pagina;
  if (pagina > 1) params.set("pagina", String(pagina));
  return params;
}

function makeHref(basePath: string, params: URLSearchParams): string {
  const qs = params.toString();
  return qs ? `${basePath}?${qs}` : basePath;
}

export interface DayDetailViewProps {
  detail: DayDetailResult;
  basePath: string;
  backHref: string;
  backLabel: string;
  csvBasePath: string;
}

/**
 * Vista compartida del detalle de un día (boletos por compra y recargas) para
 * Superadministrador (`/superadmin/reportes/dia/[fecha]`) y Administrador (`/admin/ingresos/[fecha]`).
 */
export function DayDetailView({
  detail,
  basePath,
  backHref,
  backLabel,
  csvBasePath,
}: DayDetailViewProps) {
  const { filters, scope, totals } = detail;

  const boletosHref = makeHref(
    basePath,
    buildQueryParams(filters, { vista: "boletos", pagina: 1 }),
  );
  const recargasHref = makeHref(
    basePath,
    buildQueryParams(filters, { vista: "recargas", pagina: 1 }),
  );
  const csvHref = makeHref(csvBasePath, buildQueryParams(filters, { pagina: 1 }));

  const hasActiveFilters = Boolean(
    (scope.canSelectDock && filters.muelle) ||
    (scope.canSelectVesselKind && filters.tipo) ||
    filters.pago ||
    filters.devolucion,
  );

  const serializedSales: SerializedDaySale[] = detail.sales.map((s) => ({
    id: s.id,
    createdAtIso: s.createdAt.toISOString(),
    paymentMethod: s.paymentMethod,
    passengerDisplay: s.passengerDisplay,
    registeredByName: s.registeredByName,
    dockName: s.dockName,
    vesselName: s.vesselName,
    vesselKind: s.vesselKind,
    destinationDockName: s.destinationDockName,
    categoriesSummary: s.categoriesSummary,
    seatNumbersLabel: s.seatNumbersLabel,
    ticketCodesLabel: s.ticketCodesLabel,
    chargedCents: s.chargedCents,
    refundedCents: s.refundedCents,
    netCents: s.netCents,
    hasAnyCancellation: s.hasAnyCancellation,
    hasRefund: s.hasRefund,
    refundedOnAnotherDay: s.refundedOnAnotherDay,
    refundMethodSummary: s.refundMethodSummary,
    cancellationSummary: s.cancellationSummary.map((c) => ({
      cancelledByName: c.cancelledByName,
      cancelledAtIso: c.cancelledAt.toISOString(),
    })),
    boardings: s.boardings.map((b) => ({
      id: b.id,
      ticketCode: b.ticketCode,
      seatNumber: b.seatNumber,
      fareCategory: b.fareCategory,
      status: b.status,
      amountChargedCents: b.amountChargedCents,
      refundedAmountCents: b.refundedAmountCents,
      refundMethod: b.refundMethod,
      refundCashShiftId: b.refundCashShiftId,
      cancelledAtIso: b.cancelledAt ? b.cancelledAt.toISOString() : null,
      cancelledByName: b.cancelledByName,
      cancelReason: b.cancelReason,
      vehicleLabel: b.vehicleLabel,
      vehiclePlate: b.vehiclePlate,
      vehicleTypeName: b.vehicleTypeName,
    })),
  }));

  return (
    <div className="space-y-5">
      {/* Regresar */}
      <div className="print:hidden">
        <Link
          href={backHref}
          className="text-brand-accent hover:text-brand inline-flex min-h-11 items-center gap-1.5 text-sm font-bold hover:underline"
        >
          <ArrowLeft className="size-4" aria-hidden="true" />
          {backLabel}
        </Link>
      </div>

      {/* Encabezado */}
      <header className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <p className="text-brand-accent text-xs font-bold tracking-wider uppercase">
            Detalle del día · {scope.dockName}
            {scope.area ? ` · ${areaLabel(scope.area)}` : ""}
          </p>
          <h1 className="font-heading text-ink mt-0.5 text-2xl font-bold tracking-tight first-letter:uppercase sm:text-3xl">
            {detail.fullDateLabel}
          </h1>
          <p className="text-ink-muted mt-0.5 text-sm">
            {detail.dateKey} · hora de México (America/Mexico_City)
          </p>
        </div>

        <a
          href={csvHref}
          className="border-line-strong text-ink hover:bg-surface inline-flex min-h-11 items-center gap-2 rounded-xl border bg-white px-4 text-sm font-bold print:hidden"
        >
          <Download className="size-4" aria-hidden="true" />
          Exportar CSV
        </a>
      </header>

      {/* Pestañas Boletos | Recargas */}
      <nav
        aria-label="Vistas del detalle del día"
        className="border-line flex flex-wrap gap-2 border-b pb-3 print:hidden"
      >
        <Link
          href={boletosHref}
          aria-current={detail.tab === "boletos" ? "page" : undefined}
          className={`inline-flex min-h-11 items-center rounded-full px-5 text-sm font-bold ${
            detail.tab === "boletos"
              ? "bg-brand text-white"
              : "border-line-strong text-ink hover:bg-surface border bg-white"
          }`}
        >
          Boletos
        </Link>
        <Link
          href={recargasHref}
          aria-current={detail.tab === "recargas" ? "page" : undefined}
          className={`inline-flex min-h-11 items-center rounded-full px-5 text-sm font-bold ${
            detail.tab === "recargas"
              ? "bg-brand text-white"
              : "border-line-strong text-ink hover:bg-surface border bg-white"
          }`}
        >
          Recargas
        </Link>
      </nav>

      {/* Filtros (en pestaña Boletos o filtro de muelle en Superadmin) */}
      {(detail.tab === "boletos" || scope.canSelectDock) && (
        <section
          aria-label="Filtros del día"
          className="border-line rounded-2xl border bg-white p-4 shadow-xs print:hidden"
        >
          <form method="GET" action={basePath} className="flex flex-wrap items-end gap-3">
            {detail.tab === "recargas" && <input type="hidden" name="vista" value="recargas" />}

            {scope.canSelectDock && (
              <div className="flex flex-col gap-1">
                <label htmlFor="filter-muelle" className="text-ink-muted text-xs font-bold">
                  Muelle
                </label>
                <select
                  id="filter-muelle"
                  name="muelle"
                  defaultValue={filters.muelle ?? "ALL"}
                  className={selectClass}
                >
                  <option value="ALL">Ambos muelles</option>
                  {scope.docks.map((d) => (
                    <option key={d.id} value={d.id}>
                      {d.name}
                    </option>
                  ))}
                </select>
              </div>
            )}

            {detail.tab === "boletos" && scope.canSelectVesselKind && (
              <div className="flex flex-col gap-1">
                <label htmlFor="filter-tipo" className="text-ink-muted text-xs font-bold">
                  Tipo de embarcación
                </label>
                <select
                  id="filter-tipo"
                  name="tipo"
                  defaultValue={filters.tipo ?? "ALL"}
                  className={selectClass}
                >
                  <option value="ALL">Todas</option>
                  <option value="BOAT">Lancha</option>
                  <option value="FERRY">Transbordador</option>
                </select>
              </div>
            )}

            {detail.tab === "boletos" && (
              <div className="flex flex-col gap-1">
                <label htmlFor="filter-pago" className="text-ink-muted text-xs font-bold">
                  Forma de pago
                </label>
                <select
                  id="filter-pago"
                  name="pago"
                  defaultValue={filters.pago ?? "ALL"}
                  className={selectClass}
                >
                  <option value="ALL">Todas</option>
                  <option value="BALANCE">Saldo con QR</option>
                  <option value="CASH">Efectivo</option>
                </select>
              </div>
            )}

            {detail.tab === "boletos" && (
              <label className="text-ink inline-flex min-h-11 cursor-pointer items-center gap-2 rounded-xl px-2 text-sm font-semibold">
                <input
                  type="checkbox"
                  name="devolucion"
                  value="1"
                  defaultChecked={Boolean(filters.devolucion)}
                  className="accent-brand size-4"
                />
                Solo con devolución
              </label>
            )}

            <button
              type="submit"
              className="bg-brand hover:bg-brand-hover min-h-11 cursor-pointer rounded-xl px-5 text-sm font-bold text-white"
            >
              Filtrar
            </button>

            {hasActiveFilters && (
              <Link
                href={detail.tab === "recargas" ? `${basePath}?vista=recargas` : basePath}
                className="text-brand-accent inline-flex min-h-11 items-center px-2 text-sm font-bold underline underline-offset-4"
              >
                Quitar filtros
              </Link>
            )}
          </form>
        </section>
      )}

      {detail.invalid.length > 0 && (
        <p
          role="alert"
          className="bg-warning-bg text-warning-ink rounded-xl border border-[#9a5b00]/30 p-3 text-sm font-semibold"
        >
          Se ignoró un filtro no válido:{" "}
          {detail.invalid.map((f) => FIELD_LABELS[f] ?? f).join(", ")}.
        </p>
      )}

      {/* Contenido de la pestaña activa */}
      {detail.tab === "boletos" ? (
        <>
          <p className="text-ink-muted text-sm tabular-nums" aria-live="polite">
            {detail.salesTotal} {detail.salesTotal === 1 ? "compra" : "compras"} ·{" "}
            {totals.ticketsSold} {totals.ticketsSold === 1 ? "boleto vendido" : "boletos vendidos"}{" "}
            · página {detail.page} de {detail.totalPages}
          </p>

          <section
            aria-label="Compras de boletos"
            className="border-line overflow-hidden rounded-2xl border bg-white p-4 shadow-xs sm:px-5"
          >
            <DaySalesTable
              sales={serializedSales}
              showDockColumn={scope.canSelectDock && scope.dockId === null}
            />
          </section>

          {/* Totales y cuadre del día */}
          <section
            aria-label="Totales del día"
            className="border-line space-y-3 rounded-2xl border bg-white p-5 shadow-xs"
          >
            <h2 className="font-heading text-ink text-lg font-bold">Totales del día</h2>
            <dl className="grid gap-3 sm:grid-cols-3">
              <div className="bg-surface rounded-xl p-3.5">
                <dt className="text-ink-muted text-xs font-semibold">
                  Ingreso bruto (compras del día)
                </dt>
                <dd className="font-heading text-ink mt-1 text-2xl font-bold tabular-nums">
                  {formatPesos(totals.grossRevenueCents)}
                </dd>
                <p className="text-ink-muted mt-0.5 text-xs tabular-nums">
                  Saldo {formatPesos(totals.balanceGrossCents)} · Efectivo{" "}
                  {formatPesos(totals.cashGrossCents)}
                </p>
              </div>

              <div className="bg-surface rounded-xl p-3.5">
                <dt className="text-ink-muted text-xs font-semibold">
                  Devoluciones hechas este día
                </dt>
                <dd className="font-heading text-danger-ink mt-1 text-2xl font-bold tabular-nums">
                  {totals.refundsCents > 0
                    ? `−${formatPesos(totals.refundsCents)}`
                    : formatPesos(0)}
                </dd>
                <p className="text-ink-muted mt-0.5 text-xs tabular-nums">
                  Saldo {formatPesos(totals.balanceRefundsCents)} · Efectivo{" "}
                  {formatPesos(totals.cashRefundsCents)}
                </p>
              </div>

              <div className="bg-surface rounded-xl p-3.5">
                <dt className="text-ink-muted text-xs font-semibold">Ingreso neto del día</dt>
                <dd className="font-heading text-brand mt-1 text-2xl font-bold tabular-nums">
                  {formatPesos(totals.netRevenueCents)}
                </dd>
                <p className="text-ink-muted mt-0.5 text-xs tabular-nums">
                  Bruto menos devoluciones hechas este día
                </p>
              </div>
            </dl>

            <div className="text-ink-muted space-y-1 text-xs">
              <p>
                Devoluciones hechas este día:{" "}
                <strong className="text-ink tabular-nums">
                  {formatPesos(totals.refundsCents)}
                </strong>{" "}
                (se cuentan por fecha de devolución, igual que en Reportes). Si una compra de hoy se
                devolvió otro día, su fecha de devolución aparece en la fila.
              </p>
              {totals.pendingCashRefundsCount > 0 && (
                <p className="text-warning-ink font-semibold tabular-nums">
                  Efectivo pendiente de entregar: {totals.pendingCashRefundsCount} (
                  {formatPesos(totals.pendingCashRefundsCents)})
                </p>
              )}
              {totals.cancelledWithoutRefundCount > 0 && (
                <p className="tabular-nums">
                  Cancelados sin devolución este día: {totals.cancelledWithoutRefundCount} (
                  {formatPesos(totals.cancelledWithoutRefundCents)}) — permanecen en el ingreso
                  neto.
                </p>
              )}
            </div>
          </section>
        </>
      ) : (
        <>
          <p className="text-ink-muted text-sm tabular-nums" aria-live="polite">
            {detail.topUpsTotal} {detail.topUpsTotal === 1 ? "recarga" : "recargas"} · página{" "}
            {detail.page} de {detail.totalPages}
          </p>

          <section
            aria-label="Recargas del día"
            className="border-line overflow-hidden rounded-2xl border bg-white p-4 shadow-xs sm:px-5"
          >
            <ScrollTable label="Recargas del día">
              <table className="w-full min-w-[680px] border-collapse text-left text-sm">
                <thead>
                  <tr className="border-line text-ink-muted border-b-2 text-xs font-bold uppercase">
                    <th scope="col" className="px-2 py-2.5">
                      Hora
                    </th>
                    <th scope="col" className="px-2 py-2.5">
                      Pasajero
                    </th>
                    <th scope="col" className="px-2 py-2.5">
                      Tipo
                    </th>
                    <th scope="col" className="px-2 py-2.5 text-right">
                      Monto
                    </th>
                    <th scope="col" className="px-2 py-2.5">
                      Muelle y admin
                    </th>
                    <th scope="col" className="px-2 py-2.5">
                      Referencia
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-line divide-y">
                  {detail.topUps.length === 0 ? (
                    <tr>
                      <td colSpan={6} className="text-ink-muted px-3 py-8 text-center text-sm">
                        No hay recargas registradas en este día.
                      </td>
                    </tr>
                  ) : (
                    detail.topUps.map((item) => (
                      <tr key={item.id} className="hover:bg-surface/40">
                        <td className="text-ink px-2 py-3 whitespace-nowrap tabular-nums">
                          {timeFormat.format(item.createdAt)}
                        </td>
                        <td className="text-ink px-2 py-3 font-semibold">{item.passengerName}</td>
                        <td className="px-2 py-3 whitespace-nowrap">
                          <span
                            className={`inline-flex rounded-full px-2.5 py-0.5 text-xs font-bold ${
                              item.type === "TOPUP_CASH"
                                ? "bg-warning-bg text-warning-ink"
                                : "bg-sky-100 text-sky-900"
                            }`}
                          >
                            {topUpTypeLabel(item.type)}
                          </span>
                        </td>
                        <td className="text-ink px-2 py-3 text-right font-bold whitespace-nowrap tabular-nums">
                          {formatPesos(item.amountCents)}
                        </td>
                        <td className="text-ink-muted px-2 py-3 text-xs">
                          {item.type === "TOPUP_CASH"
                            ? [item.dockName, item.performedByName].filter(Boolean).join(" · ") ||
                              "—"
                            : "—"}
                        </td>
                        <td className="text-ink-muted px-2 py-3 font-mono text-xs">
                          {item.reference}
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </ScrollTable>
          </section>

          <section
            aria-label="Total de recargas del día"
            className="border-line flex flex-wrap items-baseline justify-between gap-3 rounded-2xl border bg-white p-5 shadow-xs"
          >
            <div>
              <h2 className="font-heading text-ink text-lg font-bold">Total de recargas del día</h2>
              <p className="text-ink-muted text-xs tabular-nums">
                {scope.includeOnlineTopUps
                  ? `Efectivo en taquilla ${formatPesos(totals.cashTopUpCents)} · En línea ${formatPesos(totals.onlineTopUpCents)}`
                  : "Solo recargas en efectivo de turnos de este muelle"}
              </p>
            </div>
            <p className="font-heading text-brand text-2xl font-bold tabular-nums">
              {formatPesos(totals.totalTopUpCents)}
            </p>
          </section>
        </>
      )}

      {/* Paginación */}
      {detail.totalPages > 1 && (
        <nav aria-label="Páginas" className="flex items-center gap-4 text-sm print:hidden">
          {detail.page > 1 && (
            <Link
              className="text-brand-accent inline-flex min-h-11 items-center font-bold underline underline-offset-4"
              href={makeHref(basePath, buildQueryParams(filters, { pagina: detail.page - 1 }))}
            >
              ← Anterior
            </Link>
          )}
          <span className="text-ink-muted tabular-nums">
            Página {detail.page} de {detail.totalPages}
          </span>
          {detail.page < detail.totalPages && (
            <Link
              className="text-brand-accent inline-flex min-h-11 items-center font-bold underline underline-offset-4"
              href={makeHref(basePath, buildQueryParams(filters, { pagina: detail.page + 1 }))}
            >
              Siguiente →
            </Link>
          )}
        </nav>
      )}
    </div>
  );
}
