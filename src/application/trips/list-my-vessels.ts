// Embarcaciones del chofer con su salida actual (RF-069). La gestión de flota del admin vive en application/fleet.
import { DomainError } from "@/domain/shared/domain-error";
import { canFinishTrip, canStartTrip } from "@/domain/trips/trip-rules";

import type { DriverVessel, DriverVesselsReader } from "./ports";

export interface MyVessel extends DriverVessel {
  availableSeats: number | null;
  /** Puede solicitar salida (abordando o cerrada, embarcación activa, sin solicitud pendiente). */
  canRequestStart: boolean;
  /** Tiene una solicitud de salida esperando confirmación del admin. */
  hasPendingStartRequest: boolean;
  /** Puede avisar asiento libre (lancha en BOARDING_CLOSED con lugares libres y sin aviso pendiente). */
  canRequestSeatRelease: boolean;
  /** Tiene un aviso de asiento libre esperando que el admin reabra el abordaje. */
  hasPendingSeatRelease: boolean;
  /** Alias conservado por compatibilidad; equivale a `canRequestStart`. */
  canStart: boolean;
  canFinish: boolean;
}

export function createListMyVessels(reader: DriverVesselsReader) {
  return async function listMyVessels(driverId: string): Promise<MyVessel[]> {
    if (!driverId.trim()) {
      throw new DomainError("INVALID_TRIP_INPUT", "Falta la identidad del chofer.");
    }
    const vessels = await reader.listVesselsOfDriver(driverId);
    return vessels.map((vessel) => {
      const status = vessel.departure?.status;
      const startRequested = vessel.departure?.startRequestedAt != null;
      const seatReleaseRequested = vessel.departure?.seatReleaseRequestedAt != null;
      const inUseByMe = vessel.inUseByMe ?? true;
      const availableSeats = vessel.departure
        ? Math.max(0, vessel.departure.passengerCapacity - vessel.departure.occupiedSeats)
        : null;
      const canRequest =
        inUseByMe &&
        vessel.status === "ACTIVE" &&
        status !== undefined &&
        canStartTrip(status) &&
        !startRequested;
      const canRequestSeatRelease =
        inUseByMe &&
        vessel.status === "ACTIVE" &&
        vessel.kind === "BOAT" &&
        status === "BOARDING_CLOSED" &&
        (availableSeats ?? 0) > 0 &&
        !seatReleaseRequested;
      const hasPendingSeatRelease =
        vessel.kind === "BOAT" && status === "BOARDING_CLOSED" && seatReleaseRequested;
      return {
        ...vessel,
        inUseByMe,
        inUseByOtherName: vessel.inUseByOtherName ?? null,
        availableSeats,
        canRequestStart: canRequest,
        hasPendingStartRequest: status !== undefined && canStartTrip(status) && startRequested,
        canRequestSeatRelease,
        hasPendingSeatRelease,
        canStart: canRequest,
        canFinish: status !== undefined && canFinishTrip(status),
      };
    });
  };
}
