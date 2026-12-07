import { DomainError } from "@/domain/shared/domain-error";
import {
  VESSEL_PASSENGER_CAPACITY_MAX,
  VESSEL_PASSENGER_CAPACITY_MIN,
  VESSEL_VEHICLE_CAPACITY_MAX,
  VESSEL_VEHICLE_CAPACITY_MIN,
} from "@/domain/shared/input-limits";

export const VESSEL_KINDS = ["BOAT", "FERRY"] as const;
export type VesselKind = (typeof VESSEL_KINDS)[number];

export const VESSEL_STATUSES = ["ACTIVE", "MAINTENANCE", "SEIZED", "OUT_OF_SERVICE"] as const;
export type VesselStatus = (typeof VESSEL_STATUSES)[number];

export interface VehicleCapacityInput {
  vehicleTypeId: number;
  capacity: number;
}

export interface ValidateVesselRulesInput {
  code: string;
  name: string;
  kind: VesselKind;
  registration: string;
  passengerCapacity: number;
  vehicleCapacities?: VehicleCapacityInput[];
}

export function validateVesselRules(input: ValidateVesselRulesInput): {
  code: string;
  name: string;
  kind: VesselKind;
  registration: string;
  passengerCapacity: number;
  vehicleCapacities: VehicleCapacityInput[];
} {
  const code = input.code.trim().toUpperCase();
  const name = input.name.trim();
  const registration = input.registration.trim().toUpperCase();

  if (!code) {
    throw new DomainError("INVALID_VESSEL_CODE", "El código de la embarcación es obligatorio.");
  }
  if (!name) {
    throw new DomainError("INVALID_VESSEL_NAME", "El nombre de la embarcación es obligatorio.");
  }
  if (!registration) {
    throw new DomainError(
      "INVALID_VESSEL_REGISTRATION",
      "La matrícula de la embarcación es obligatoria.",
    );
  }
  if (
    !Number.isInteger(input.passengerCapacity) ||
    input.passengerCapacity < VESSEL_PASSENGER_CAPACITY_MIN ||
    input.passengerCapacity > VESSEL_PASSENGER_CAPACITY_MAX
  ) {
    throw new DomainError(
      "INVALID_PASSENGER_CAPACITY",
      `La capacidad de pasajeros debe ser un entero entre ${VESSEL_PASSENGER_CAPACITY_MIN} y ${VESSEL_PASSENGER_CAPACITY_MAX}.`,
    );
  }

  const rawCapacities = input.vehicleCapacities ?? [];
  if (input.kind === "BOAT" && rawCapacities.some((c) => c.capacity > 0)) {
    throw new DomainError(
      "BOAT_CANNOT_CARRY_VEHICLES",
      "Una lancha no puede tener capacidad vehicular.",
    );
  }

  const seen = new Set<number>();
  const vehicleCapacities: VehicleCapacityInput[] = [];
  for (const item of rawCapacities) {
    if (
      !Number.isInteger(item.capacity) ||
      item.capacity < VESSEL_VEHICLE_CAPACITY_MIN ||
      item.capacity > VESSEL_VEHICLE_CAPACITY_MAX
    ) {
      throw new DomainError(
        "INVALID_VEHICLE_CAPACITY",
        `La capacidad por tipo de vehículo debe estar entre ${VESSEL_VEHICLE_CAPACITY_MIN} y ${VESSEL_VEHICLE_CAPACITY_MAX}.`,
      );
    }
    if (seen.has(item.vehicleTypeId)) {
      throw new DomainError(
        "DUPLICATE_VEHICLE_TYPE_CAPACITY",
        "No se puede repetir el mismo tipo de vehículo.",
      );
    }
    seen.add(item.vehicleTypeId);
    if (input.kind === "FERRY") {
      vehicleCapacities.push({
        vehicleTypeId: item.vehicleTypeId,
        capacity: item.capacity,
      });
    }
  }

  return {
    code,
    name,
    kind: input.kind,
    registration,
    passengerCapacity: input.passengerCapacity,
    vehicleCapacities,
  };
}
