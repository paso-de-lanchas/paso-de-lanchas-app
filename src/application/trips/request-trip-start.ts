import { z } from "zod";

import type { ScheduleAvailabilityChecker } from "@/application/departures/enqueue-departure";
import type { Clock } from "@/application/shared/ports";
import { DomainError } from "@/domain/shared/domain-error";
import { canStartTrip } from "@/domain/trips/trip-rules";

import type { TripDeparture, TripRepository } from "./ports";

const requestTripStartSchema = z.object({
  departureId: z.string().trim().min(1),
  driverId: z.string().trim().min(1),
});

export type RequestTripStartInput = z.infer<typeof requestTripStartSchema>;

/**
 * El chofer solicita permiso al administrador del muelle de origen para zarpar.
 * Exige salida en `BOARDING` o `BOARDING_CLOSED`, embarcación asignada al chofer,
 * horario abierto y sin solicitud pendiente.
 */
export function createRequestTripStart(
  repo: TripRepository,
  clock: Clock,
  scheduleChecker?: ScheduleAvailabilityChecker,
) {
  return async function requestTripStart(input: RequestTripStartInput): Promise<TripDeparture> {
    const parsed = requestTripStartSchema.safeParse(input);
    if (!parsed.success) {
      throw new DomainError(
        "INVALID_TRIP_INPUT",
        "Los datos para solicitar la salida son inválidos.",
      );
    }
    const { departureId, driverId } = parsed.data;

    const departure = await repo.findDeparture(departureId);
    if (!departure) {
      throw new DomainError("DEPARTURE_NOT_FOUND", "No se encontró la salida indicada.");
    }

    const assigned = await repo.isDriverAssignedToVessel(driverId, departure.vesselId);
    if (!assigned) {
      throw new DomainError("VESSEL_ACCESS_DENIED", "Esta embarcación no está asignada a ti.");
    }

    if (
      repo.isDriverUsingVessel &&
      !(await repo.isDriverUsingVessel(driverId, departure.vesselId))
    ) {
      throw new DomainError(
        "VESSEL_NOT_IN_USE",
        "Primero elige esta embarcación con «Usar esta embarcación».",
      );
    }

    if (!canStartTrip(departure.status)) {
      throw new DomainError(
        "INVALID_DEPARTURE_STATE",
        "Solo puedes solicitar salida cuando tu embarcación está abordando o con abordaje cerrado.",
      );
    }

    if (departure.startRequestedAt !== null) {
      throw new DomainError(
        "START_ALREADY_REQUESTED",
        "Ya enviaste una solicitud de salida para este viaje.",
      );
    }

    const now = clock.now();
    if (scheduleChecker) {
      const availability = await scheduleChecker.isServiceOpenAt(departure.originDockId, now);
      if (!availability.open) {
        throw new DomainError(
          "SERVICE_CLOSED",
          availability.reason ??
            "No puedes solicitar salida fuera del horario de servicio del muelle.",
        );
      }
    }

    if (!repo.requestTripStartInTx) {
      throw new DomainError(
        "UNSUPPORTED_OPERATION",
        "El repositorio de viajes no soporta solicitudes de salida.",
      );
    }

    return repo.requestTripStartInTx({
      departureId: departure.id,
      requestedAt: now,
      requestedById: driverId,
      audit: {
        userId: driverId,
        action: "TRIP_START_REQUESTED",
        details: {
          vesselId: departure.vesselId,
          originDockId: departure.originDockId,
          status: departure.status,
          occupiedSeats: departure.occupiedSeats,
          requestedAt: now.toISOString(),
        },
      },
    });
  };
}
