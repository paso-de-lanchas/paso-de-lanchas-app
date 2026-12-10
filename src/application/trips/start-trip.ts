import { z } from "zod";

import type { ScheduleAvailabilityChecker } from "@/application/departures/enqueue-departure";
import type { Clock } from "@/application/shared/ports";
import { assertDepartureTransition } from "@/domain/departures/departure-state";
import { DomainError } from "@/domain/shared/domain-error";

import type { TripDeparture, TripRepository } from "./ports";

const startTripSchema = z.object({
  departureId: z.string().trim().min(1),
  actor: z.object({
    userId: z.string().trim().min(1),
    role: z.literal("ADMIN"),
    dockId: z.string().trim().min(1).nullable().optional(),
  }),
});

export type StartTripInput = z.infer<typeof startTripSchema>;

/**
 * Confirma la salida de un viaje previamente solicitado por el chofer.
 * Solo el administrador del muelle de origen puede confirmar la salida y solo
 * cuando el muelle está abierto en horario de servicio.
 */
export function createStartTrip(
  repo: TripRepository,
  clock: Clock,
  scheduleChecker?: ScheduleAvailabilityChecker,
) {
  return async function startTrip(input: StartTripInput): Promise<TripDeparture> {
    const parsed = startTripSchema.safeParse(input);
    if (!parsed.success) {
      throw new DomainError(
        "INVALID_TRIP_INPUT",
        "Solo el administrador del muelle puede confirmar el inicio del viaje.",
      );
    }
    const { departureId, actor } = parsed.data;

    const departure = await repo.findDeparture(departureId);
    if (!departure) {
      throw new DomainError("DEPARTURE_NOT_FOUND", "No se encontró la salida indicada.");
    }

    if (!actor.dockId || actor.dockId !== departure.originDockId) {
      throw new DomainError(
        "DOCK_ACCESS_DENIED",
        "Debes tener un muelle asignado y solo puedes confirmar salidas de tu muelle.",
      );
    }

    if (departure.startRequestedAt === null) {
      throw new DomainError(
        "START_NOT_REQUESTED",
        "El chofer debe solicitar la salida antes de poder confirmarla.",
      );
    }

    const now = clock.now();
    if (scheduleChecker) {
      const availability = await scheduleChecker.isServiceOpenAt(departure.originDockId, now);
      if (!availability.open) {
        throw new DomainError(
          "SERVICE_CLOSED",
          availability.reason ??
            "No se puede confirmar una salida fuera del horario de servicio del muelle.",
        );
      }
    }

    // Desde BOARDING hay que cerrar el abordaje antes de salir (RF-070).
    const closesBoarding = departure.status === "BOARDING";
    if (closesBoarding) assertDepartureTransition("BOARDING", "BOARDING_CLOSED");
    assertDepartureTransition(closesBoarding ? "BOARDING_CLOSED" : departure.status, "IN_TRANSIT");

    return repo.startTripInTx({
      departureId: departure.id,
      fromStatus: departure.status,
      closedBoardingAt: closesBoarding ? now : null,
      departedAt: now,
      startedById: actor.userId,
      audit: {
        userId: actor.userId,
        action: "TRIP_STARTED",
        details: {
          role: actor.role,
          closedBoarding: closesBoarding,
          requestedBy: departure.startRequestedById,
          confirmedBy: actor.userId,
        },
      },
    });
  };
}
