import { systemClock } from "@/application/shared/ports";
import { createListDockTrips } from "@/application/trips/list-dock-trips";
import { TripActionButton } from "@/app/chofer/trip-action-button";
import { prisma } from "@/infrastructure/db/prisma";
import { PrismaDockTripsReader } from "@/infrastructure/trips/prisma-dock-trips-reader";
import { getMaxTripMinutes } from "@/infrastructure/trips/trip-settings";

import { finishTripAsAdminAction, startTripAsAdminAction } from "./trip-actions";

const STATUS_LABEL: Record<string, string> = {
  BOARDING: "Abordando",
  BOARDING_CLOSED: "Abordaje cerrado",
  IN_TRANSIT: "En tránsito",
};

export async function DockTrips({ dockId }: { dockId: string }) {
  const maxMinutes = await getMaxTripMinutes();
  const listDockTrips = createListDockTrips(new PrismaDockTripsReader(prisma), systemClock);
  const trips = await listDockTrips(dockId, maxMinutes);

  return (
    <section aria-labelledby="dock-trips-heading" className="space-y-3">
      <h2 id="dock-trips-heading" className="font-heading text-ink text-lg font-bold">
        Viajes del muelle
      </h2>
      {trips.length === 0 && <p className="text-ink-muted text-sm">No hay viajes activos.</p>}
      {trips.map((trip) => (
        <article key={trip.id} className="border-line space-y-2 rounded-2xl border bg-white p-4">
          <p className="text-ink text-sm">
            <strong>{trip.vesselName}</strong> ({trip.vesselCode}) · {STATUS_LABEL[trip.status]} ·{" "}
            {trip.originDockName} → {trip.destinationDockName}
          </p>
          <p className="text-ink-muted text-xs">
            Ocupación: {trip.occupiedSeats} de {trip.passengerCapacity}
          </p>
          {trip.overdue && (
            <p role="alert" className="text-sm font-bold text-red-700">
              Lleva {trip.minutesInTransit} min en tránsito (máximo {maxMinutes}). Confirma con el
              chofer.
            </p>
          )}
          {trip.canStart && (
            <TripActionButton
              departureId={trip.id}
              action={startTripAsAdminAction}
              label="Iniciar viaje"
              pendingLabel="Iniciando…"
            />
          )}
          {trip.canFinish && (
            <TripActionButton
              departureId={trip.id}
              action={finishTripAsAdminAction}
              label="Terminar viaje"
              pendingLabel="Terminando…"
              variant="outline"
              confirmMessage="¿Terminar el viaje? Se creará la salida de regreso."
            />
          )}
        </article>
      ))}
    </section>
  );
}
