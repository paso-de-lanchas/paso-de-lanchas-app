import { z } from "zod";

import { InputError } from "@/application/shared/input-error";
import { DomainError } from "@/domain/shared/domain-error";
import { optionalMexicanPhoneSchema, personNameSchema } from "@/domain/shared/validators";

import type { DriverRepository, DriverSummary } from "./ports";

export const updateDriverSchema = z.object({
  fullName: personNameSchema({
    requiredMessage: "El nombre completo debe tener al menos 2 caracteres.",
    tooLongMessage: "El nombre completo no puede exceder 80 caracteres.",
  }),
  phone: optionalMexicanPhoneSchema("Escribe un celular válido a 10 dígitos."),
});

export interface UpdateDriverInput {
  driverId: string;
  fullName: string;
  phone?: string | null;
}

export function createUpdateDriver(repository: DriverRepository) {
  return async function execute(input: UpdateDriverInput): Promise<DriverSummary> {
    const parsed = updateDriverSchema.safeParse({
      fullName: input.fullName,
      phone: input.phone ?? null,
    });

    if (!parsed.success) {
      const issue = parsed.error.issues[0];
      const field = String(issue?.path[0] ?? "fullName");
      throw new InputError({
        [field]: issue?.message ?? "Datos del chofer inválidos.",
      });
    }

    const driver = await repository.findDriverById(input.driverId);
    if (!driver || driver.deletedAt !== null) {
      throw new DomainError("DRIVER_NOT_FOUND", "El chofer no existe.");
    }

    if (driver.role !== "DRIVER") {
      throw new DomainError(
        "USER_NOT_DRIVER",
        "El usuario seleccionado no tiene el rol de chofer.",
      );
    }

    return repository.updateDriverProfile(input.driverId, {
      fullName: parsed.data.fullName,
      phone: parsed.data.phone,
    });
  };
}
