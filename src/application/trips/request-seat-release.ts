import { z } from "zod";

import type { Clock } from "@/application/shared/ports";
import { DomainError } from "@/domain/shared/domain-error";

import type { TripDeparture, TripRepository } from "./ports";

const seatReleaseInputSchema = z.object({
  departureId: z.string().trim().min(1),
  driverId: z.string().trim().min(1),
});

export type RequestSeatReleaseInput = z.infer<typeof seatReleaseInputSchema>;
export type CancelSeatReleaseRequestInput = z.infer<typeof seatReleaseInputSchema>;

/**
 * El chofer avisa al administrador del muelle de origen que su lancha con abordaje cerrado
 * tiene lugares libres (p. ej. porque un pasajero canceló desde la app) para reabrir el abordaje.
 */
export function createRequestSeatRelease(repo: TripRepository, clock: Clock) {
  return async function requestSeatRelease(input: RequestSeatReleaseInput): Promise<TripDeparture> {
    const parsed = seatReleaseInputSchema.safeParse(input);
    if (!parsed.success) {
      throw new DomainError(
        "INVALID_TRIP_INPUT",
        "Los datos para avisar asiento libre son inválidos.",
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

    if (departure.vesselKind !== "BOAT") {
      throw new DomainError(
        "FERRY_NOT_ALLOWED",
        "El aviso de asiento libre solo aplica a lanchas.",
      );
    }

    if (departure.status !== "BOARDING_CLOSED") {
      throw new DomainError(
        "INVALID_DEPARTURE_STATE",
        "Solo puedes avisar asiento libre cuando el abordaje está cerrado.",
      );
    }

    const availableSeats = departure.passengerCapacity - departure.occupiedSeats;
    if (availableSeats <= 0) {
      throw new DomainError("DEPARTURE_FULL", "No hay lugares libres en esta salida.");
    }

    if (departure.seatReleaseRequestedAt != null) {
      throw new DomainError(
        "SEAT_RELEASE_ALREADY_REQUESTED",
        "Ya enviaste un aviso de asiento libre para esta salida.",
      );
    }

    if (!repo.requestSeatReleaseInTx) {
      throw new DomainError(
        "UNSUPPORTED_OPERATION",
        "El repositorio de viajes no soporta avisos de asiento libre.",
      );
    }

    const now = clock.now();
    return repo.requestSeatReleaseInTx({
      departureId: departure.id,
      requestedAt: now,
      requestedById: driverId,
      audit: {
        userId: driverId,
        action: "SEAT_RELEASE_REQUESTED",
        details: {
          vesselId: departure.vesselId,
          originDockId: departure.originDockId,
          occupiedSeats: departure.occupiedSeats,
          passengerCapacity: departure.passengerCapacity,
          availableSeats,
          requestedAt: now.toISOString(),
        },
      },
    });
  };
}

/**
 * El chofer retira su aviso de asiento libre antes de que el administrador responda.
 */
export function createCancelSeatReleaseRequest(repo: TripRepository) {
  return async function cancelSeatReleaseRequest(
    input: CancelSeatReleaseRequestInput,
  ): Promise<TripDeparture> {
    const parsed = seatReleaseInputSchema.safeParse(input);
    if (!parsed.success) {
      throw new DomainError(
        "INVALID_TRIP_INPUT",
        "Los datos para retirar el aviso de asiento libre son inválidos.",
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

    if (departure.status !== "BOARDING_CLOSED") {
      throw new DomainError(
        "INVALID_DEPARTURE_STATE",
        "La salida ya no está con abordaje cerrado.",
      );
    }

    if (departure.seatReleaseRequestedAt == null) {
      throw new DomainError(
        "SEAT_RELEASE_NOT_REQUESTED",
        "No hay un aviso de asiento libre pendiente para retirar.",
      );
    }

    if (!repo.clearSeatReleaseRequestInTx) {
      throw new DomainError(
        "UNSUPPORTED_OPERATION",
        "El repositorio de viajes no soporta retirar avisos de asiento libre.",
      );
    }

    return repo.clearSeatReleaseRequestInTx({
      departureId: departure.id,
      audit: {
        userId: driverId,
        action: "SEAT_RELEASE_REQUEST_CANCELLED",
        details: {
          vesselId: departure.vesselId,
          originDockId: departure.originDockId,
        },
      },
    });
  };
}
