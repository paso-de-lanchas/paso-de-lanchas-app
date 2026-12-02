import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";

import { createGetCashDesk, createGetDayDashboard } from "@/application/cash/cash-desk";
import type { CashShiftView } from "@/application/cash/ports";
import { SkeletonRegion, SkeletonTable } from "@/components/ui/skeleton";
import { Money } from "@/domain/shared/money";
import { PrismaCashShiftRepository } from "@/infrastructure/cash/prisma-cash-shift-repository";
import { requireRole } from "@/lib/auth/require-role";

import { CloseShiftButton } from "./close-shift-button";

export const metadata: Metadata = { title: "Caja · Corte y tablero del día" };

const timeFormat = new Intl.DateTimeFormat("es-MX", {
  timeZone: "America/Mexico_City",
  dateStyle: "medium",
  timeStyle: "short",
});

function CutTable({ shift, label }: { shift: CashShiftView; label: string }) {
  const { cut } = shift;
  return (
    <table className="w-full text-sm" aria-label={label}>
      <tbody>
        <tr className="border-line border-b">
          <td className="py-2">Recargas en efectivo ({cut.cashTopUps.count})</td>
          <td className="py-2 text-right">{cut.cashTopUps.amount.format()}</td>
        </tr>
        <tr className="border-line border-b">
          <td className="py-2">Boletos de taquilla en efectivo ({cut.ticketSales.count})</td>
          <td className="py-2 text-right">{cut.ticketSales.amount.format()}</td>
        </tr>
        <tr className="border-line border-b">
          <td className="py-2">Devoluciones en efectivo ({cut.cashRefunds.count})</td>
          <td className="py-2 text-right">−{cut.cashRefunds.amount.format()}</td>
        </tr>
        <tr>
          <td className="py-2 font-bold">Total a entregar</td>
          <td className="py-2 text-right text-base font-bold" aria-label="Total a entregar">
            {cut.total.format()}
          </td>
        </tr>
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

  return (
    <>
      <section
        aria-labelledby="corte-titulo"
        className="border-line flex flex-col gap-3 rounded-2xl border bg-white p-4 shadow-xs"
      >
        <h2 id="corte-titulo" className="font-heading text-ink text-lg font-bold">
          Corte de caja
        </h2>
        {desk.open ? (
          <>
            <p className="text-ink-muted text-xs">
              Turno abierto en {desk.open.dockName} desde {timeFormat.format(desk.open.openedAt)}.
              Se abre solo con la primera operación en efectivo.
            </p>
            <CutTable shift={desk.open} label="Corte del turno abierto" />
          </>
        ) : (
          <p className="text-ink-muted text-sm">
            No tienes un turno de caja abierto. Se abre solo con tu primera recarga o venta en
            efectivo.
          </p>
        )}
        {/* Siempre montado: así el mensaje del cierre no se pierde cuando el turno desaparece. */}
        <CloseShiftButton hasOpenShift={desk.open !== null} />
        {desk.lastClosed && (
          <div className="border-line mt-2 border-t pt-3">
            <h3 className="text-ink text-sm font-bold">
              Último cierre · {timeFormat.format(desk.lastClosed.closedAt!)}
            </h3>
            <CutTable shift={desk.lastClosed} label="Corte del último turno cerrado" />
          </div>
        )}
      </section>

      <section
        aria-labelledby="tablero-titulo"
        className="border-line flex flex-col gap-3 rounded-2xl border bg-white p-4 shadow-xs"
      >
        <div>
          <h2 id="tablero-titulo" className="font-heading text-ink text-lg font-bold">
            Tablero del día
          </h2>
          <p className="text-ink-muted text-xs">{board.dateKey} · hora de México</p>
        </div>
        <table className="w-full text-sm" aria-label="Tablero del día por muelle">
          <thead>
            <tr className="text-ink-muted border-line border-b text-left text-xs">
              <th className="py-2">Muelle</th>
              <th className="py-2 text-right">Pasajeros</th>
              <th className="py-2 text-right">Ingresos</th>
              <th className="py-2 text-right">Viajes</th>
            </tr>
          </thead>
          <tbody>
            {board.rows.map((row) => (
              <tr key={row.dockId} className="border-line border-b">
                <td className="py-2">{row.dockName}</td>
                <td className="py-2 text-right">{row.passengers}</td>
                <td className="py-2 text-right">{Money.fromCents(row.revenueCents).format()}</td>
                <td className="py-2 text-right">{row.trips}</td>
              </tr>
            ))}
            <tr className="font-bold">
              <td className="py-2">Total</td>
              <td className="py-2 text-right">{board.totals.passengers}</td>
              <td className="py-2 text-right">
                {Money.fromCents(board.totals.revenueCents).format()}
              </td>
              <td className="py-2 text-right">{board.totals.trips}</td>
            </tr>
          </tbody>
        </table>
        <p className="text-ink-muted text-xs">
          Pasajeros e ingresos: abordajes vigentes del día por muelle de salida. Viajes: salidas que
          iniciaron el día.
        </p>
      </section>
    </>
  );
}

export default function CashDeskPage() {
  return (
    <main className="mx-auto flex w-full max-w-3xl flex-1 flex-col gap-5 px-4 py-6">
      <header>
        <Link href="/admin" className="text-brand text-xs font-semibold hover:underline">
          ← Volver a Administración
        </Link>
        <h1 className="font-heading text-ink mt-1 text-2xl font-bold">Caja</h1>
        <p className="text-ink-muted text-xs">Corte de tu turno y resumen del día.</p>
      </header>
      <Suspense
        fallback={
          <SkeletonRegion label="Cargando caja…" className="space-y-5">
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
