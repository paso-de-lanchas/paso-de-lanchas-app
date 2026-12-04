// Embarcaciones del chofer con su salida actual (RF-069). La gestión de flota del admin vive en application/fleet.
import { DomainError } from "@/domain/shared/domain-error";
import { canFinishTrip, canStartTrip } from "@/domain/trips/trip-rules";

import type { DriverVessel, DriverVesselsReader } from "./ports";

export interface MyVessel extends DriverVessel {
  availableSeats: number | null;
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
      return {
        ...vessel,
        availableSeats: vessel.departure
          ? Math.max(0, vessel.departure.passengerCapacity - vessel.departure.occupiedSeats)
          : null,
        // Solo una embarcación activa puede iniciar viaje; un viaje en tránsito siempre puede terminarse.
        canStart: vessel.status === "ACTIVE" && status !== undefined && canStartTrip(status),
        canFinish: status !== undefined && canFinishTrip(status),
      };
    });
  };
}
