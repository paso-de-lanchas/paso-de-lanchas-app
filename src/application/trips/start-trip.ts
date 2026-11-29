import { z } from "zod";

import type { Clock } from "@/application/shared/ports";
import { assertDepartureTransition } from "@/domain/departures/departure-state";
import { DomainError } from "@/domain/shared/domain-error";

import type { TripDeparture, TripRepository } from "./ports";

const startTripSchema = z.object({
  departureId: z.string().trim().min(1),
  actor: z.object({
    userId: z.string().trim().min(1),
    role: z.enum(["DRIVER", "ADMIN"]),
    dockId: z.string().trim().min(1).nullable().optional(),
  }),
});

export type StartTripInput = z.infer<typeof startTripSchema>;

export function createStartTrip(repo: TripRepository, clock: Clock) {
  return async function startTrip(input: StartTripInput): Promise<TripDeparture> {
    const parsed = startTripSchema.safeParse(input);
    if (!parsed.success) {
      throw new DomainError("INVALID_TRIP_INPUT", "Los datos para iniciar el viaje son inválidos.");
    }
    const { departureId, actor } = parsed.data;

    const departure = await repo.findDeparture(departureId);
    if (!departure) {
      throw new DomainError("DEPARTURE_NOT_FOUND", "No se encontró la salida indicada.");
    }

    // Permisos: el chofer solo opera sus embarcaciones; el admin, su muelle.
    if (actor.role === "DRIVER") {
      const assigned = await repo.isDriverAssignedToVessel(actor.userId, departure.vesselId);
      if (!assigned) {
        throw new DomainError("VESSEL_ACCESS_DENIED", "Esta embarcación no está asignada a ti.");
      }
    } else if (!actor.dockId || actor.dockId !== departure.originDockId) {
      throw new DomainError(
        "DOCK_ACCESS_DENIED",
        "Debes tener un muelle asignado y solo puedes operar salidas de tu muelle.",
      );
    }

    // Desde BOARDING hay que cerrar el abordaje antes de salir (RF-070).
    const closesBoarding = departure.status === "BOARDING";
    if (closesBoarding) assertDepartureTransition("BOARDING", "BOARDING_CLOSED");
    assertDepartureTransition(closesBoarding ? "BOARDING_CLOSED" : departure.status, "IN_TRANSIT");

    const now = clock.now();
    return repo.startTripInTx({
      departureId: departure.id,
      fromStatus: departure.status,
      closedBoardingAt: closesBoarding ? now : null,
      departedAt: now,
      startedById: actor.userId,
      audit: {
        userId: actor.userId,
        action: "TRIP_STARTED",
        details: { role: actor.role, closedBoarding: closesBoarding },
      },
    });
  };
}
