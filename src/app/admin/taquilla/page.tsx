import { Anchor, Landmark, Users, Wallet } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { z } from "zod";

import {
  SkeletonCard,
  SkeletonForm,
  SkeletonHeader,
  SkeletonRegion,
} from "@/components/ui/skeleton";
import type { VesselKind } from "@/domain/fares/fare";
import { createPrismaBoardingQueries } from "@/infrastructure/boarding/prisma-boarding-queries";
import { createPrismaTicketOfficeQueries } from "@/infrastructure/boarding/prisma-ticket-office-queries";
import { prisma } from "@/infrastructure/db/prisma";
import { PrismaDepartureRepository } from "@/infrastructure/departures/prisma-departure-repository";
import { getCurrentStaffPost } from "@/lib/auth/auth";
import { requireRole } from "@/lib/auth/require-role";

import { ScanPanel } from "./scan-panel";
import { TaquillaNotificationsBox } from "./taquilla-notifications-box";
import { TicketOfficePanels } from "./ticket-office-panels";
import { VesselKindTabs } from "./vessel-kind-tabs";

export const metadata: Metadata = { title: "Taquilla · Venta y abordaje" };

const tipoParamSchema = z.enum(["lancha", "transbordador"]).catch("lancha");

type SearchParamsPromise = Promise<{ tipo?: string | string[] }>;

function resolveVesselKind(rawTipo: string | string[] | undefined): VesselKind {
  const first = Array.isArray(rawTipo) ? rawTipo[0] : rawTipo;
  const parsed = tipoParamSchema.parse(first);
  return parsed === "transbordador" ? "FERRY" : "BOAT";
}

async function TaquillaContent({ searchParams }: { searchParams: SearchParamsPromise }) {
  const [admin, params] = await Promise.all([requireRole("ADMIN"), searchParams]);
  const post = await getCurrentStaffPost(admin.id);
  const vesselKind: VesselKind = post.area ?? resolveVesselKind(params.tipo);
  const kindNoun = vesselKind === "FERRY" ? "transbordador" : "lancha";
  const ticketOfficeQueries = createPrismaTicketOfficeQueries();
  const departureRepo = new PrismaDepartureRepository(prisma);

  const [boarding, ticketDeparture, cancellableBoardings, queuedDepartures, vessels] = post.dockId
    ? await Promise.all([
        createPrismaBoardingQueries().findDockBoarding(post.dockId, vesselKind),
        ticketOfficeQueries.findTicketOfficeDeparture(post.dockId, new Date(), vesselKind),
        ticketOfficeQueries.listCancellableBoardings(post.dockId, post.area ?? undefined),
        departureRepo.listDeparturesByDock(post.dockId),
        departureRepo.listEligibleVessels(),
      ])
    : [null, null, [], [], []];

  const vesselNameMap = new Map(vessels.map((v) => [v.id, `${v.code} · ${v.name}`]));
  const queued = queuedDepartures.filter(
    (d) => d.status === "QUEUED" && d.vesselKind === vesselKind,
  );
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
        <div className="flex flex-wrap items-center gap-3">
          {post.area ? (
            <span className="bg-brand/10 text-brand border-brand/20 inline-flex min-h-11 items-center rounded-xl border px-4 text-sm font-bold">
              {post.area === "BOAT" ? "Taquilla de lanchas" : "Taquilla del transbordador"}
            </span>
          ) : (
            <VesselKindTabs selected={vesselKind} />
          )}
          {boarding && (
            <Link
              href={`/admin/operacion/${boarding.departureId}`}
              className="border-line-strong text-ink hover:bg-surface inline-flex min-h-11 items-center gap-2 rounded-xl border bg-white px-4 text-sm font-bold"
            >
              <Users className="size-4" aria-hidden="true" />
              Lista de pasajeros
            </Link>
          )}
        </div>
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
            <ScanPanel
              vesselKind={vesselKind}
              isFerry={vesselKind === "FERRY"}
              disabled={!boarding}
            />
            <TicketOfficePanels
              vesselKind={vesselKind}
              departure={ticketDeparture}
              boardings={cancellableBoardings}
            />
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
                <h2 className="font-heading text-ink text-lg font-bold">
                  Salida actual ({vesselKind === "FERRY" ? "Transbordador" : "Lancha"})
                </h2>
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
                          .map((v) => `${v.label} ${v.occupied}/${v.capacity}`)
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
                  No hay {kindNoun} abordando en este muelle. Confirma la llegada o abre abordaje en{" "}
                  <Link href="/admin/operacion" className="text-brand-accent font-bold underline">
                    Operación del muelle
                  </Link>
                  .
                </p>
              )}
            </section>

            <section className="border-line flex flex-col gap-2.5 rounded-2xl border bg-white p-5 shadow-xs">
              <h2 className="font-heading text-ink text-base font-bold">
                Fila de {vesselKind === "FERRY" ? "transbordadores" : "lanchas"}
              </h2>
              {queued.length === 0 ? (
                <p className="text-ink-muted text-xs">
                  No hay {vesselKind === "FERRY" ? "transbordadores" : "lanchas"} formados en fila.
                </p>
              ) : (
                <ol className="divide-line divide-y text-sm">
                  {queued.map((dep, index) => (
                    <li
                      key={dep.id}
                      className="flex items-center justify-between gap-2 py-2 first:pt-0 last:pb-0"
                    >
                      <span className="text-ink font-semibold">
                        <strong className="text-brand mr-1.5 tabular-nums">{index + 1}.</strong>
                        {vesselNameMap.get(dep.vesselId) ?? "Embarcación"}
                      </span>
                      <span className="text-ink-muted text-xs tabular-nums">
                        {dep.arrivalConfirmedAt === null
                          ? "Por confirmar"
                          : `${dep.passengerCapacity} lug.`}
                      </span>
                    </li>
                  ))}
                </ol>
              )}
            </section>

            <TaquillaNotificationsBox />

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
                <li>• Lancha y Transbordador pueden abordar al mismo tiempo en el mismo muelle.</li>
                <li>• Un QR con vehículo solo puede cobrarse en modo Transbordador.</li>
                <li>
                  • Al llenarse una embarcación, su abordaje se cierra y pasa la siguiente
                  confirmada de su tipo.
                </li>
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

export default function TaquillaPage({ searchParams }: { searchParams: SearchParamsPromise }) {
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
      <TaquillaContent searchParams={searchParams} />
    </Suspense>
  );
}
