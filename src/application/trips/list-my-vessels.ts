// Embarcaciones del chofer con su salida actual (RF-069). La gestión de flota del admin vive en application/fleet.
import { DomainError } from "@/domain/shared/domain-error";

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
        // Mismas reglas que start-trip / finish-trip: la pantalla solo muestra el botón válido.
        canStart: status === "BOARDING" || status === "BOARDING_CLOSED",
        canFinish: status === "IN_TRANSIT",
      };
    });
  };
}
