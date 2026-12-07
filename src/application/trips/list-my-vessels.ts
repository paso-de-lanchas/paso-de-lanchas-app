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
      const inUseByMe = vessel.inUseByMe ?? true;
      const canRequest =
        inUseByMe &&
        vessel.status === "ACTIVE" &&
        status !== undefined &&
        canStartTrip(status) &&
        !startRequested;
      return {
        ...vessel,
        inUseByMe,
        inUseByOtherName: vessel.inUseByOtherName ?? null,
        availableSeats: vessel.departure
          ? Math.max(0, vessel.departure.passengerCapacity - vessel.departure.occupiedSeats)
          : null,
        canRequestStart: canRequest,
        hasPendingStartRequest: status !== undefined && canStartTrip(status) && startRequested,
        canStart: canRequest,
        canFinish: status !== undefined && canFinishTrip(status),
      };
    });
  };
}
