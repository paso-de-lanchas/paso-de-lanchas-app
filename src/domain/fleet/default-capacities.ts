import { DEFAULT_FERRY_SPACE_CAPACITY, VEHICLE_SPACES, type VehicleSpace } from "./vehicle-space";
import type { VesselKind } from "./vessel";

/**
 * Capacidades predeterminadas al dar de alta una embarcación.
 */
export const DEFAULT_PASSENGER_CAPACITY: Record<VesselKind, number> = {
  BOAT: 40,
  FERRY: 40,
};

/** Devuelve la capacidad predeterminada de un espacio de vehículos según el tipo de embarcación. */
export function defaultCapacityForVehicleSpace(kind: VesselKind, space: VehicleSpace): number {
  return kind === "FERRY" ? DEFAULT_FERRY_SPACE_CAPACITY[space] : 0;
}

/** Construye el mapa `space -> capacidad` predeterminado según el tipo de embarcación. */
export function buildDefaultVehicleSpaceCapacities(kind: VesselKind): Record<VehicleSpace, number> {
  const result = {} as Record<VehicleSpace, number>;
  for (const space of VEHICLE_SPACES) {
    result[space] = defaultCapacityForVehicleSpace(kind, space);
  }
  return result;
}
