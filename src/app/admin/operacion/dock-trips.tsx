import { AlertTriangle, Map as MapIcon, Users, XCircle } from "lucide-react";
import Link from "next/link";

import { TripActionButton } from "@/app/chofer/trip-action-button";
import { systemClock } from "@/application/shared/ports";
import { createListDockTrips } from "@/application/trips/list-dock-trips";
import { canOperateKind, type StaffArea } from "@/domain/auth/staff-area";
import { prisma } from "@/infrastructure/db/prisma";
import { PrismaDockTripsReader } from "@/infrastructure/trips/prisma-dock-trips-reader";
import { getMaxTripMinutes } from "@/infrastructure/trips/trip-settings";

import { ReopenBoardingButton } from "./reopen-boarding-button";
import { finishTripAsAdminAction } from "./trip-actions";

const STATUS_LABEL: Record<string, string> = {
  BOARDING: "Abordando",
  BOARDING_CLOSED: "Abordaje cerrado",
  IN_TRANSIT: "En tránsito",
};

const STATUS_BADGE: Record<string, string> = {
  BOARDING: "bg-success-bg text-success-ink",
  BOARDING_CLOSED: "bg-warning-bg text-warning-ink",
  IN_TRANSIT: "bg-sky-100 text-sky-900",
};

export async function DockTrips({ dockId, area = null }: { dockId: string; area?: StaffArea }) {
  const maxMinutes = await getMaxTripMinutes();
  const listDockTrips = createListDockTrips(new PrismaDockTripsReader(prisma), systemClock);
  const trips = (await listDockTrips(dockId, maxMinutes)).filter((t) =>
    canOperateKind(area, t.vesselKind),
  );

  return (
    <section
      aria-labelledby="dock-trips-heading"
      className="border-line flex flex-col gap-3 rounded-2xl border bg-white p-5 shadow-xs"
    >
      <div className="flex items-center justify-between gap-2">
        <h2 id="dock-trips-heading" className="font-heading text-ink text-lg font-bold">
          Viajes del muelle
        </h2>
        <Link
          href="/admin/mapa"
          className="text-brand-accent hover:text-brand inline-flex items-center gap-1 text-xs font-bold hover:underline"
        >
          <MapIcon className="size-3.5" aria-hidden="true" />
          Ver en el mapa
        </Link>
      </div>

      {trips.length === 0 ? (
        <p className="text-ink-muted text-sm">No hay viajes activos en este momento.</p>
      ) : (
        <div className="flex flex-col gap-3">
          {trips.map((trip) => (
            <article
              key={trip.id}
              className="border-line flex flex-col gap-2.5 rounded-xl border p-3.5"
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex flex-wrap items-center gap-1.5">
                  <span className="bg-surface text-ink rounded-full px-2 py-0.5 text-[11px] font-bold">
                    {trip.vesselKind === "FERRY" ? "Transbordador" : "Lancha"}
                  </span>
                  <p className="text-ink text-sm font-bold">
                    {trip.vesselName}{" "}
                    <span className="text-ink-muted font-normal">({trip.vesselCode})</span>
                  </p>
                </div>
                <span
                  className={`rounded-full px-2.5 py-0.5 text-xs font-bold ${
                    STATUS_BADGE[trip.status] ?? "bg-surface text-ink-muted"
                  }`}
                >
                  {STATUS_LABEL[trip.status] ?? trip.status}
                </span>
              </div>

              <p className="text-ink-muted text-xs">
                {trip.originDockName} → {trip.destinationDockName} ·{" "}
                <strong className="text-ink tabular-nums">
                  {trip.occupiedSeats}/{trip.passengerCapacity}
                </strong>{" "}
                lugares
                {trip.status === "IN_TRANSIT" && trip.minutesInTransit !== null
                  ? ` · ${trip.minutesInTransit} min en tránsito`
                  : ""}
              </p>

              {trip.overdue && (
                <p
                  role="alert"
                  className="bg-danger-bg text-danger-ink flex items-start gap-2 rounded-lg p-2.5 text-xs font-bold"
                >
                  <AlertTriangle className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
                  <span>
                    Lleva {trip.minutesInTransit} min en tránsito (máximo {maxMinutes}). Confirma
                    con el chofer.
                  </span>
                </p>
              )}

              <div className="flex flex-wrap items-start gap-2 pt-0.5">
                {trip.canFinish && (
                  <TripActionButton
                    departureId={trip.id}
                    action={finishTripAsAdminAction}
                    label="Terminar viaje"
                    pendingLabel="Terminando…"
                    variant="outline"
                    confirmMessage="¿Terminar el viaje? Se creará la salida de regreso pendiente de confirmación."
                  />
                )}
                <Link
                  href={`/admin/operacion/${trip.id}`}
                  className="border-line text-ink hover:bg-surface inline-flex min-h-11 items-center gap-1 rounded-lg border bg-white px-3 text-xs font-bold sm:min-h-9"
                >
                  <Users className="size-3.5" aria-hidden="true" />
                  Pasajeros
                </Link>
                {trip.canReopen && <ReopenBoardingButton departureId={trip.id} />}
                {(trip.status === "BOARDING" || trip.status === "BOARDING_CLOSED") && (
                  <Link
                    href={`/admin/operacion/${trip.id}?cancelar=1`}
                    className="border-danger-ink/40 text-danger-ink hover:bg-danger-bg inline-flex min-h-11 items-center gap-1 rounded-lg border bg-white px-3 text-xs font-bold sm:min-h-9"
                  >
                    <XCircle className="size-3.5" aria-hidden="true" />
                    Cancelar
                  </Link>
                )}
              </div>
            </article>
          ))}
        </div>
      )}
    </section>
  );
}
