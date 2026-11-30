import type { Clock } from "@/application/shared/ports";
import { DomainError } from "@/domain/shared/domain-error";
import {
  canFinishTrip,
  canStartTrip,
  isTripOverdue,
  minutesInTransit,
} from "@/domain/trips/trip-rules";

import type { DockTrip, DockTripsReader } from "./ports";

export interface DockTripView extends DockTrip {
  minutesInTransit: number | null;
  overdue: boolean;
  canStart: boolean;
  canFinish: boolean;
}

export function createListDockTrips(reader: DockTripsReader, clock: Clock) {
  return async function listDockTrips(
    dockId: string,
    maxTripMinutes: number,
  ): Promise<DockTripView[]> {
    if (!dockId.trim()) {
      throw new DomainError("DOCK_ACCESS_DENIED", "Falta el muelle del administrador.");
    }
    const now = clock.now();
    const trips = await reader.listActiveTripsByDock(dockId);
    return trips.map((trip) => {
      const transit = trip.status === "IN_TRANSIT" && trip.departedAt !== null;
      return {
        ...trip,
        minutesInTransit: transit ? minutesInTransit(trip.departedAt!, now) : null,
        overdue: transit && isTripOverdue(trip.departedAt!, now, maxTripMinutes),
        canStart: canStartTrip(trip.status),
        canFinish: canFinishTrip(trip.status),
      };
    });
  };
}
