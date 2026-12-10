import { Download } from "lucide-react";
import type { Metadata } from "next";
import { Suspense } from "react";

import { createGetCashDesk, createGetDayDashboard } from "@/application/cash/cash-desk";
import type { CashShiftView } from "@/application/cash/ports";
import { SkeletonCard, SkeletonRegion, SkeletonTable } from "@/components/ui/skeleton";
import { Money } from "@/domain/shared/money";
import { PrismaCashShiftRepository } from "@/infrastructure/cash/prisma-cash-shift-repository";
import { requireRole } from "@/lib/auth/require-role";

import { CloseShiftButton } from "./close-shift-button";

export const metadata: Metadata = { title: "Corte de caja del turno" };

const dateTimeFormat = new Intl.DateTimeFormat("es-MX", {
  timeZone: "America/Mexico_City",
  dateStyle: "medium",
  timeStyle: "short",
});

const timeFormat = new Intl.DateTimeFormat("es-MX", {
  timeZone: "America/Mexico_City",
  hour: "2-digit",
  minute: "2-digit",
});

const MOVEMENT_LABEL = {
  TOPUP_CASH: "Recarga",
  TICKET_SALE: "Boleto taquilla",
  CASH_REFUND: "Devolución",
} as const;

function CutTable({ shift, label }: { shift: CashShiftView; label: string }) {
  const { cut } = shift;
  return (
    <table className="w-full text-sm" aria-label={label}>
      <tbody className="divide-line divide-y">
        <tr>
          <td className="text-ink py-2.5">Recargas en efectivo ({cut.cashTopUps.count})</td>
          <td className="text-ink py-2.5 text-right font-semibold tabular-nums">
            {cut.cashTopUps.amount.format()}
          </td>
        </tr>
        <tr>
          <td className="text-ink py-2.5">
            Boletos de taquilla en efectivo ({cut.ticketSales.count})
          </td>
          <td className="text-ink py-2.5 text-right font-semibold tabular-nums">
            {cut.ticketSales.amount.format()}
          </td>
        </tr>
        <tr>
          <td className="text-ink py-2.5">Devoluciones en efectivo ({cut.cashRefunds.count})</td>
          <td className="text-danger-ink py-2.5 text-right font-semibold tabular-nums">
            −{cut.cashRefunds.amount.format()}
          </td>
        </tr>
        <tr>
          <td className="text-ink py-3 font-bold">Total a entregar</td>
          <td
            className="font-heading text-brand py-3 text-right text-lg font-bold tabular-nums"
            aria-label="Total a entregar"
          >
            {cut.total.format()}
          </td>
        </tr>
        {shift.countedCashCents !== null && shift.countedCashCents !== undefined && (
          <>
            <tr>
              <td className="text-ink-muted py-2">Efectivo contado declarado</td>
              <td className="text-ink py-2 text-right font-semibold tabular-nums">
                {Money.fromCents(shift.countedCashCents).format()}
              </td>
            </tr>
            {shift.differenceCents !== null && shift.differenceCents !== undefined && (
              <tr>
                <td className="text-ink-muted py-2">Diferencia</td>
                <td
                  className={`py-2 text-right font-bold tabular-nums ${
                    shift.differenceCents === 0
                      ? "text-success-ink"
                      : shift.differenceCents < 0
                        ? "text-danger-ink"
                        : "text-success-ink"
                  }`}
                >
                  {shift.differenceCents === 0
                    ? "$0.00 (Coincide)"
                    : `${shift.differenceCents > 0 ? "+" : "−"}${Money.fromCents(Math.abs(shift.differenceCents)).format()}`}
                </td>
              </tr>
            )}
            {shift.differenceNote && (
              <tr>
                <td colSpan={2} className="text-ink-muted py-2 text-xs">
                  Nota: {shift.differenceNote}
                </td>
              </tr>
            )}
          </>
        )}
      </tbody>
    </table>
  );
}

async function CashDeskContent() {
  const admin = await requireRole("ADMIN");
  const repo = new PrismaCashShiftRepository();
  const [desk, board] = await Promise.all([
    createGetCashDesk(repo)(admin.id),
    createGetDayDashboard(repo)(),
  ]);

  const activeShift = desk.open;

  return (
    <div className="space-y-6">
      {/* Encabezado contextual */}
      <header className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="font-heading text-ink text-2xl font-bold tracking-tight sm:text-3xl">
            Corte de caja del turno
          </h1>
          <p className="text-ink-muted mt-0.5 text-sm">
            {activeShift
              ? `${admin.fullName}${activeShift.deviceName ? ` · ${activeShift.deviceName}` : ""} · Muelle ${activeShift.dockName} · turno abierto ${dateTimeFormat.format(activeShift.openedAt)}`
              : `${admin.fullName} · sin turno de caja abierto en este momento`}
          </p>
        </div>
        {desk.lastClosed && (
          <a
            href="/api/admin/caja/corte.csv"
            className="border-line-strong text-ink hover:bg-surface inline-flex min-h-11 items-center gap-2 rounded-xl border bg-white px-4 text-sm font-bold print:hidden"
          >
            <Download className="size-4" aria-hidden="true" />
            Exportar último corte CSV
          </a>
        )}
      </header>

      {/* Tarjetas KPI del turno abierto (arqueo ciego: sin revelar montos esperados) */}
      {activeShift && (
        <section
          aria-label="Resumen de operaciones del turno"
          className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4"
        >
          <div className="border-line rounded-2xl border bg-white p-4 shadow-xs">
            <p className="text-ink-muted text-xs font-semibold">Recargas en efectivo</p>
            <p className="font-heading text-ink mt-1 text-3xl font-bold tabular-nums">
              {activeShift.cut.cashTopUps.count}
            </p>
            <p className="text-ink-muted mt-1 text-xs">
              {activeShift.cut.cashTopUps.count === 1 ? "operación" : "operaciones"} · monto oculto
              hasta conteo
            </p>
          </div>

          <div className="border-line rounded-2xl border bg-white p-4 shadow-xs">
            <p className="text-ink-muted text-xs font-semibold">Boletos de taquilla</p>
            <p className="font-heading text-ink mt-1 text-3xl font-bold tabular-nums">
              {activeShift.cut.ticketSales.count}
            </p>
            <p className="text-ink-muted mt-1 text-xs">
              {activeShift.cut.cashRefunds.count > 0
                ? `${activeShift.cut.cashRefunds.count} ${activeShift.cut.cashRefunds.count === 1 ? "devolución" : "devoluciones"} en efectivo`
                : "Sin devoluciones en efectivo"}
            </p>
          </div>

          <div className="bg-brand rounded-2xl p-4 text-white shadow-xs">
            <p className="text-xs font-semibold text-white/80">Arqueo ciego activo</p>
            <p className="font-heading mt-1 text-xl font-bold">Cuenta tu efectivo</p>
            <p className="mt-1 text-xs text-white/80">
              El esperado se muestra solo tras declarar tu conteo o al cerrar
            </p>
          </div>

          <div className="border-line rounded-2xl border bg-white p-4 shadow-xs">
            <p className="text-ink-muted text-xs font-semibold">Cobros con saldo (informativo)</p>
            <p className="font-heading text-ink mt-1 text-3xl font-bold tabular-nums">
              {Money.fromCents(activeShift.balanceSales?.amountCents ?? 0).format()}
            </p>
            <p className="text-ink-muted mt-1 text-xs">
              {activeShift.balanceSales?.count ?? 0} abordajes con QR · no es efectivo
            </p>
          </div>
        </section>
      )}

      {/* Conteo/cierre + movimientos en efectivo */}
      <div className="grid items-start gap-6 lg:grid-cols-12">
        <section
          aria-labelledby="corte-titulo"
          className="border-line flex flex-col gap-4 rounded-2xl border bg-white p-5 shadow-xs lg:col-span-5"
        >
          <h2 id="corte-titulo" className="font-heading text-ink text-xl font-bold">
            Corte y cierre de turno
          </h2>
          {activeShift ? (
            <table className="w-full text-sm" aria-label="Operaciones del turno abierto">
              <tbody className="divide-line divide-y">
                <tr>
                  <td className="text-ink py-2.5">Recargas en efectivo</td>
                  <td className="text-ink py-2.5 text-right font-semibold tabular-nums">
                    {activeShift.cut.cashTopUps.count}
                  </td>
                </tr>
                <tr>
                  <td className="text-ink py-2.5">Boletos de taquilla en efectivo</td>
                  <td className="text-ink py-2.5 text-right font-semibold tabular-nums">
                    {activeShift.cut.ticketSales.count}
                  </td>
                </tr>
                <tr>
                  <td className="text-ink py-2.5">Devoluciones en efectivo</td>
                  <td className="text-ink py-2.5 text-right font-semibold tabular-nums">
                    {activeShift.cut.cashRefunds.count}
                  </td>
                </tr>
              </tbody>
            </table>
          ) : (
            <p className="text-ink-muted text-sm">
              No tienes un turno de caja abierto. Se abre automáticamente con tu primera recarga o
              venta en efectivo.
            </p>
          )}

          {/* Siempre montado: así el mensaje del cierre no se pierde cuando el turno desaparece. */}
          <CloseShiftButton hasOpenShift={activeShift !== null} />

          {desk.lastClosed && (
            <div className="border-line mt-2 border-t pt-4">
              <h3 className="font-heading text-ink text-sm font-bold">
                Último cierre · {dateTimeFormat.format(desk.lastClosed.closedAt!)}
              </h3>
              <CutTable shift={desk.lastClosed} label="Corte del último turno cerrado" />
            </div>
          )}
        </section>

        <section
          aria-label="Movimientos en efectivo del turno"
          className="border-line flex flex-col gap-3 rounded-2xl border bg-white p-5 shadow-xs lg:col-span-7"
        >
          <h2 className="font-heading text-ink text-xl font-bold">
            Movimientos en efectivo del turno
          </h2>
          <p className="text-ink-muted text-xs">
            Por arqueo ciego, los montos en efectivo no se muestran mientras el turno está abierto.
          </p>

          {!activeShift || !activeShift.recentMovements?.length ? (
            <p className="text-ink-muted text-sm">
              No hay movimientos en efectivo registrados en un turno abierto.
            </p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full min-w-[460px] border-collapse text-left text-sm">
                <thead>
                  <tr className="border-line text-ink-muted border-b text-xs font-bold uppercase">
                    <th className="py-2 pr-3">Hora</th>
                    <th className="py-2 pr-3">Tipo</th>
                    <th className="py-2 pr-3">Pasajero</th>
                    <th className="py-2">Folio</th>
                  </tr>
                </thead>
                <tbody className="divide-line divide-y">
                  {activeShift.recentMovements.map((m) => (
                    <tr key={m.id}>
                      <td className="text-ink-muted py-2.5 pr-3 tabular-nums">
                        {timeFormat.format(m.createdAt)}
                      </td>
                      <td className="text-ink py-2.5 pr-3 font-medium">{MOVEMENT_LABEL[m.kind]}</td>
                      <td className="text-ink py-2.5 pr-3">{m.passengerLabel}</td>
                      <td className="text-ink-muted py-2.5 font-mono text-xs">{m.folio}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>
      </div>

      {/* Tablero del día por muelle (conservado de #70) */}
      <section
        aria-labelledby="tablero-titulo"
        className="border-line flex flex-col gap-3 rounded-2xl border bg-white p-5 shadow-xs"
      >
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <h2 id="tablero-titulo" className="font-heading text-ink text-xl font-bold">
            Tablero del día
          </h2>
          <p className="text-ink-muted text-xs font-semibold">{board.dateKey} · hora de México</p>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-sm" aria-label="Tablero del día por muelle">
            <thead>
              <tr className="text-ink-muted border-line border-b text-left text-xs font-bold uppercase">
                <th className="py-2.5">Muelle</th>
                <th className="py-2.5 text-right">Pasajeros</th>
                <th className="py-2.5 text-right">Ingresos</th>
                <th className="py-2.5 text-right">Viajes</th>
              </tr>
            </thead>
            <tbody className="divide-line divide-y">
              {board.rows.map((row) => (
                <tr key={row.dockId}>
                  <td className="text-ink py-2.5 font-medium">{row.dockName}</td>
                  <td className="text-ink py-2.5 text-right tabular-nums">{row.passengers}</td>
                  <td className="text-ink py-2.5 text-right font-semibold tabular-nums">
                    {Money.fromCents(row.revenueCents).format()}
                  </td>
                  <td className="text-ink py-2.5 text-right tabular-nums">{row.trips}</td>
                </tr>
              ))}
              <tr className="font-bold">
                <td className="text-ink py-3">Total</td>
                <td className="text-ink py-3 text-right tabular-nums">{board.totals.passengers}</td>
                <td className="text-brand py-3 text-right tabular-nums">
                  {Money.fromCents(board.totals.revenueCents).format()}
                </td>
                <td className="text-ink py-3 text-right tabular-nums">{board.totals.trips}</td>
              </tr>
            </tbody>
          </table>
        </div>
        <p className="text-ink-muted text-xs">
          Pasajeros: abordajes vigentes del día. Ingresos: ingreso neto del día (ventas menos
          devoluciones) por muelle de salida. Viajes: salidas que iniciaron el día.
        </p>
      </section>
    </div>
  );
}

export default function CashDeskPage() {
  return (
    <main className="mx-auto flex w-full max-w-6xl flex-1 flex-col gap-5 px-4 py-6 sm:px-6">
      <Suspense
        fallback={
          <SkeletonRegion label="Cargando caja…" className="space-y-5">
            <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
              <SkeletonCard lines={2} />
              <SkeletonCard lines={2} />
              <SkeletonCard lines={2} />
              <SkeletonCard lines={2} />
            </div>
            <SkeletonTable rows={4} cols={2} />
            <SkeletonTable rows={3} cols={4} />
          </SkeletonRegion>
        }
      >
        <CashDeskContent />
      </Suspense>
    </main>
  );
}
