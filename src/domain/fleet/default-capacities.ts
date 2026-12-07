import type { VesselKind } from "./vessel";

/**
 * Capacidades predeterminadas al dar de alta una embarcación.
 * Coinciden por nombre con `VEHICLE_TYPES_CATALOG` en `prisma/catalog-data.ts`.
 */
export const DEFAULT_PASSENGER_CAPACITY: Record<VesselKind, number> = {
  BOAT: 40,
  FERRY: 40,
};

export const DEFAULT_FERRY_VEHICLE_CAPACITIES_BY_NAME: Readonly<Record<string, number>> = {
  Automóvil: 15,
  Camioneta: 15,
  Motocicleta: 10,
  Bicicleta: 10,
};

function normalizeTypeKey(name: string): string {
  return name
    .trim()
    .toLowerCase()
    .normalize("NFD")
    .replace(/\p{Diacritic}/gu, "");
}

const NORMALIZED_FERRY_DEFAULTS = new Map<string, number>(
  Object.entries(DEFAULT_FERRY_VEHICLE_CAPACITIES_BY_NAME).map(([name, capacity]) => [
    normalizeTypeKey(name),
    capacity,
  ]),
);

/** Devuelve la capacidad predeterminada para un tipo de vehículo en un transbordador (0 si no está catalogado). */
export function defaultFerryCapacityForVehicleType(vehicleTypeName: string): number {
  return NORMALIZED_FERRY_DEFAULTS.get(normalizeTypeKey(vehicleTypeName)) ?? 0;
}

/** Construye el mapa `vehicleTypeId -> capacidad` predeterminado según el tipo de embarcación. */
export function buildDefaultVehicleCapacities(
  kind: VesselKind,
  vehicleTypes: ReadonlyArray<{ id: number; name: string }>,
): Record<number, number> {
  const result: Record<number, number> = {};
  for (const vt of vehicleTypes) {
    result[vt.id] = kind === "FERRY" ? defaultFerryCapacityForVehicleType(vt.name) : 0;
  }
  return result;
}
