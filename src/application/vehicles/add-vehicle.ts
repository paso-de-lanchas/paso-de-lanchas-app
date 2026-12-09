import { InputError, parseInput } from "@/application/shared/input-error";
import { DomainError } from "@/domain/shared/domain-error";
import { assertValidVehicleDraft } from "@/domain/vehicles/vehicle";

import type { VehicleRecord, VehicleRepository } from "./ports";
import { validateVehiclePlate, type VehicleField, vehicleSchema } from "./vehicle-input";

export interface AddVehicleDeps {
  vehicles: VehicleRepository;
}

export function createAddVehicle(deps: AddVehicleDeps) {
  return async function addVehicle(ownerId: string, rawInput: unknown): Promise<VehicleRecord> {
    const validated = parseInput<VehicleField, typeof vehicleSchema>(vehicleSchema, rawInput);

    const vehicleType = await deps.vehicles.findVehicleType(validated.vehicleTypeId);
    if (!vehicleType || !vehicleType.active) {
      throw new InputError<VehicleField>({
        vehicleTypeId: "El tipo de vehículo seleccionado no está disponible.",
      });
    }

    const plate = validateVehiclePlate(validated.plate, vehicleType.requiresPlate);
    const data = { ...validated, plate };
    assertValidVehicleDraft(data, { requiresPlate: vehicleType.requiresPlate });

    try {
      return await deps.vehicles.create({
        ownerId,
        ...data,
      });
    } catch (error) {
      if (error instanceof DomainError && error.code === "DUPLICATE_PLATE") {
        throw new InputError<VehicleField>({
          plate: "Ya registraste un vehículo con esas placas.",
        });
      }
      throw error;
    }
  };
}
