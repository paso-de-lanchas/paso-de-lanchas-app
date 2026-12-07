/**
 * Espacios compartidos de vehículos en el transbordador.
 * Regla de negocio: autos y camionetas comparten el espacio grande (CAR, 15 en total);
 * motocicletas y bicicletas comparten el espacio chico (SMALL, 10 en total).
 */

export const VEHICLE_SPACES = ["CAR", "SMALL"] as const;
export type VehicleSpace = (typeof VEHICLE_SPACES)[number];

export const VEHICLE_SPACE_LABELS: Readonly<Record<VehicleSpace, string>> = {
  CAR: "Autos y camionetas",
  SMALL: "Motos y bicicletas",
};

export const DEFAULT_FERRY_SPACE_CAPACITY: Readonly<Record<VehicleSpace, number>> = {
  CAR: 15,
  SMALL: 10,
};

export function vehicleSpaceLabel(space: VehicleSpace): string {
  return VEHICLE_SPACE_LABELS[space];
}

export function vehicleSpaceFullMessage(space: VehicleSpace): string {
  return space === "CAR"
    ? "Ya no hay espacio para autos y camionetas."
    : "Ya no hay espacio para motos y bicicletas.";
}

export function isVehicleSpace(value: string): value is VehicleSpace {
  return (VEHICLE_SPACES as readonly string[]).includes(value);
}
