import { Anchor, Landmark, Users, Wallet } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";

import {
  SkeletonCard,
  SkeletonForm,
  SkeletonHeader,
  SkeletonRegion,
} from "@/components/ui/skeleton";
import { createPrismaBoardingQueries } from "@/infrastructure/boarding/prisma-boarding-queries";
import { createPrismaTicketOfficeQueries } from "@/infrastructure/boarding/prisma-ticket-office-queries";
import { prisma } from "@/infrastructure/db/prisma";
import { PrismaDepartureRepository } from "@/infrastructure/departures/prisma-departure-repository";
import { getCurrentStaffPost } from "@/lib/auth/auth";
import { requireRole } from "@/lib/auth/require-role";

import { ScanPanel } from "./scan-panel";
import { TicketOfficePanels } from "./ticket-office-panels";

export const metadata: Metadata = { title: "Taquilla · Venta y abordaje" };

async function TaquillaContent() {
  const admin = await requireRole("ADMIN");
  const post = await getCurrentStaffPost(admin.id);
  const ticketOfficeQueries = createPrismaTicketOfficeQueries();
  const departureRepo = new PrismaDepartureRepository(prisma);

  const [boarding, ticketDeparture, cancellableBoardings, queuedDepartures, vessels] = post.dockId
    ? await Promise.all([
        createPrismaBoardingQueries().findDockBoarding(post.dockId),
        ticketOfficeQueries.findTicketOfficeDeparture(post.dockId, new Date()),
        ticketOfficeQueries.listCancellableBoardings(post.dockId),
        departureRepo.listDeparturesByDock(post.dockId),
        departureRepo.listEligibleVessels(),
      ])
    : [null, null, [], [], []];

  const vesselNameMap = new Map(vessels.map((v) => [v.id, `${v.code} · ${v.name}`]));
  const queued = queuedDepartures.filter((d) => d.status === "QUEUED");
  const occupancyPct =
    boarding && boarding.passengerCapacity > 0
      ? Math.min(100, Math.round((boarding.occupiedSeats / boarding.passengerCapacity) * 100))
      : 0;

  return (
    <main className="mx-auto flex w-full max-w-6xl flex-1 flex-col gap-5 px-4 py-6 sm:px-6">
      <header className="flex flex-wrap items-end justify-between gap-3 print:hidden">
        <div>
          <h1 className="font-heading text-ink text-2xl font-bold tracking-tight sm:text-3xl">
            Taquilla
          </h1>
          <p className="text-ink-muted mt-0.5 text-sm">
            Escanea QR con lector USB o cámara, vende boletos en efectivo o cancela un abordaje.
          </p>
        </div>
        {boarding && (
          <Link
            href={`/admin/operacion/${boarding.departureId}`}
            className="border-line-strong text-ink hover:bg-surface inline-flex min-h-10 items-center gap-2 rounded-xl border bg-white px-4 text-sm font-bold"
          >
            <Users className="size-4" aria-hidden="true" />
            Lista de pasajeros
          </Link>
        )}
      </header>

      {!post.dockId ? (
        <p
          role="alert"
          className="border-danger-ink/30 bg-danger-bg text-danger-ink rounded-2xl border p-4 text-sm font-bold"
        >
          Tu cuenta no tiene un muelle asignado. Pide al superadministrador que te asigne uno.
        </p>
      ) : !post.deviceId ? (
        <p
          role="alert"
          className="border-danger-ink/30 bg-danger-bg text-danger-ink rounded-2xl border p-4 text-sm font-bold"
        >
          Esta computadora no está autorizada para tu muelle. Entra desde la computadora de la
          taquilla.
        </p>
      ) : (
        <div className="grid items-start gap-6 lg:grid-cols-12">
          {/* Columna principal: escaneo + venta en efectivo + abordajes activos */}
          <div className="flex flex-col gap-5 lg:col-span-8">
            <ScanPanel isFerry={boarding?.vesselKind === "FERRY"} disabled={!boarding} />
            <TicketOfficePanels departure={ticketDeparture} boardings={cancellableBoardings} />
          </div>

          {/* Columna lateral: salida actual, fila, accesos rápidos y reglas */}
          <aside
            aria-label="Salida actual y ayuda"
            className="flex flex-col gap-4 lg:sticky lg:top-20 lg:col-span-4 print:hidden"
          >
            <section
              aria-label="Embarcación abordando"
              className="border-line flex flex-col gap-3 rounded-2xl border bg-white p-5 shadow-xs"
            >
              <div className="flex items-center justify-between gap-2">
                <h2 className="font-heading text-ink text-lg font-bold">Salida actual</h2>
                {boarding ? (
                  <span className="bg-success-bg text-success-ink rounded-full px-2.5 py-0.5 text-xs font-bold">
                    Abordando
                  </span>
                ) : (
                  <span className="bg-surface text-ink-muted rounded-full px-2.5 py-0.5 text-xs font-bold">
                    Sin salida
                  </span>
                )}
              </div>

              {boarding ? (
                <>
                  <div>
                    <p className="font-heading text-ink text-lg font-bold">
                      {boarding.vesselName} → {boarding.destinationDockName}
                    </p>
                    {boarding.vehicleSpaces.length > 0 && (
                      <p className="text-ink-muted mt-0.5 text-xs">
                        {boarding.vehicleSpaces
                          .map((v) => `${v.vehicleTypeName}: ${v.occupied}/${v.capacity}`)
                          .join(" · ")}
                      </p>
                    )}
                  </div>

                  <div className="flex items-baseline gap-2">
                    <p
                      className="font-heading text-ink text-4xl font-bold tabular-nums"
                      aria-label="Lugares ocupados"
                    >
                      {boarding.occupiedSeats}/{boarding.passengerCapacity}
                    </p>
                    <span className="text-ink-muted text-sm">lugares</span>
                  </div>

                  <div
                    className="bg-surface h-3 w-full overflow-hidden rounded-full"
                    role="progressbar"
                    aria-valuenow={boarding.occupiedSeats}
                    aria-valuemin={0}
                    aria-valuemax={boarding.passengerCapacity}
                    aria-label="Progreso de abordaje"
                  >
                    <div
                      className="bg-brand-accent h-full rounded-full"
                      style={{ width: `${occupancyPct}%` }}
                    />
                  </div>
                </>
              ) : (
                <p className="text-ink-muted text-sm">
                  No hay ninguna embarcación abordando en este muelle. Inicia el abordaje en{" "}
                  <Link href="/admin/operacion" className="text-brand-accent font-bold underline">
                    Operación del muelle
                  </Link>
                  .
                </p>
              )}
            </section>

            <section className="border-line flex flex-col gap-2.5 rounded-2xl border bg-white p-5 shadow-xs">
              <h2 className="font-heading text-ink text-base font-bold">Fila en este muelle</h2>
              {queued.length === 0 ? (
                <p className="text-ink-muted text-xs">No hay embarcaciones formadas en fila.</p>
              ) : (
                <ol className="divide-line divide-y text-sm">
                  {queued.map((dep, index) => (
                    <li
                      key={dep.id}
                      className="flex items-center justify-between py-2 first:pt-0 last:pb-0"
                    >
                      <span className="text-ink font-semibold">
                        <strong className="text-brand mr-1.5 tabular-nums">{index + 1}.</strong>
                        {vesselNameMap.get(dep.vesselId) ?? "Embarcación"}
                      </span>
                      <span className="text-ink-muted text-xs tabular-nums">
                        {dep.passengerCapacity} lug.
                      </span>
                    </li>
                  ))}
                </ol>
              )}
            </section>

            <section className="border-line flex flex-col gap-2 rounded-2xl border bg-white p-5 shadow-xs">
              <h2 className="font-heading text-ink text-base font-bold">Acciones de taquilla</h2>
              <Link
                href="/admin/recargas"
                className="bg-brand-accent hover:bg-brand inline-flex min-h-11 items-center justify-center gap-2 rounded-xl px-4 text-sm font-bold text-white"
              >
                <Wallet className="size-4" aria-hidden="true" />
                Recarga en efectivo
              </Link>
              <Link
                href="/admin/caja"
                className="border-line-strong text-ink hover:bg-surface inline-flex min-h-11 items-center justify-center gap-2 rounded-xl border bg-white px-4 text-sm font-bold"
              >
                <Landmark className="size-4" aria-hidden="true" />
                Corte de caja del turno
              </Link>
              <Link
                href="/admin/operacion"
                className="border-line-strong text-ink hover:bg-surface inline-flex min-h-11 items-center justify-center gap-2 rounded-xl border bg-white px-4 text-sm font-bold"
              >
                <Anchor className="size-4" aria-hidden="true" />
                Operación del muelle
              </Link>
            </section>

            <section className="border-line flex flex-col gap-2 rounded-2xl border bg-white p-5 shadow-xs">
              <h2 className="font-heading text-ink text-base font-bold">Reglas rápidas</h2>
              <ul className="text-ink-muted space-y-1.5 text-xs leading-relaxed">
                <li>• Nunca se venden ni escanean más lugares que la capacidad de la salida.</li>
                <li>
                  • Al llenarse la embarcación, su abordaje se cierra y pasa la siguiente de la
                  fila.
                </li>
                <li>• Cada boleto en efectivo tiene folio único y se suma a tu corte de caja.</li>
                <li>
                  • Estudiante e INAPAM: verifica credencial física vigente antes de dejar pasar.
                </li>
              </ul>
            </section>
          </aside>
        </div>
      )}
    </main>
  );
}

export default function TaquillaPage() {
  return (
    <Suspense
      fallback={
        <main className="mx-auto flex w-full max-w-6xl flex-1 flex-col px-4 py-6 sm:px-6">
          <SkeletonRegion label="Cargando taquilla…" className="space-y-4">
            <SkeletonHeader showBack={false} />
            <div className="grid gap-6 lg:grid-cols-12">
              <div className="space-y-4 lg:col-span-8">
                <SkeletonForm fields={2} />
                <SkeletonCard lines={3} />
              </div>
              <div className="space-y-4 lg:col-span-4">
                <SkeletonCard lines={3} />
                <SkeletonCard lines={2} />
              </div>
            </div>
          </SkeletonRegion>
        </main>
      }
    >
      <TaquillaContent />
    </Suspense>
  );
}
