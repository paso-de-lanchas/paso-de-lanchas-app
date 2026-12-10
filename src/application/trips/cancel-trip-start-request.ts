import { z } from "zod";

import { DomainError } from "@/domain/shared/domain-error";
import { canStartTrip } from "@/domain/trips/trip-rules";

import type { TripDeparture, TripRepository } from "./ports";

const cancelTripStartRequestSchema = z.object({
  departureId: z.string().trim().min(1),
  driverId: z.string().trim().min(1),
});

export type CancelTripStartRequestInput = z.infer<typeof cancelTripStartRequestSchema>;

/**
 * El chofer cancela su propia solicitud de salida pendiente antes de que el admin la confirme.
 */
export function createCancelTripStartRequest(repo: TripRepository) {
  return async function cancelTripStartRequest(
    input: CancelTripStartRequestInput,
  ): Promise<TripDeparture> {
    const parsed = cancelTripStartRequestSchema.safeParse(input);
    if (!parsed.success) {
      throw new DomainError(
        "INVALID_TRIP_INPUT",
        "Los datos para cancelar la solicitud de salida son inválidos.",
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
        "La salida ya no está esperando confirmación.",
      );
    }

    if (departure.startRequestedAt === null) {
      throw new DomainError(
        "START_NOT_REQUESTED",
        "No hay una solicitud de salida pendiente para cancelar.",
      );
    }

    if (!repo.clearTripStartRequestInTx) {
      throw new DomainError(
        "UNSUPPORTED_OPERATION",
        "El repositorio de viajes no soporta cancelar solicitudes de salida.",
      );
    }

    return repo.clearTripStartRequestInTx({
      departureId: departure.id,
      audit: {
        userId: driverId,
        action: "TRIP_START_REQUEST_CANCELLED",
        details: {
          vesselId: departure.vesselId,
          originDockId: departure.originDockId,
        },
      },
    });
  };
}
