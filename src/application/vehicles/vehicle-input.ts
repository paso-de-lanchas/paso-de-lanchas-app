import { z } from "zod";

import { InputError } from "@/application/shared/input-error";
import {
  isValidPhotoUrl,
  isValidPlate,
  normalizePlate,
  resolveVehiclePlate,
  VEHICLE_BRAND_MAX_LENGTH,
  VEHICLE_MODEL_MAX_LENGTH,
  VEHICLE_PLATE_MAX_LENGTH,
  VEHICLE_PLATE_MIN_LENGTH,
} from "@/domain/vehicles/vehicle";
import { productNameSchema } from "@/domain/shared/validators";
import { isColorOption } from "@/domain/vehicles/vehicle-appearance";

const requiredPlateSchema = z
  .string({ error: "Las placas son obligatorias." })
  .transform((value) => normalizePlate(value))
  .refine((value) => value.length > 0, {
    message: "Las placas son obligatorias.",
  })
  .refine((value) => value.length >= VEHICLE_PLATE_MIN_LENGTH, {
    message: `Las placas deben tener al menos ${VEHICLE_PLATE_MIN_LENGTH} caracteres.`,
  })
  .refine((value) => value.length <= VEHICLE_PLATE_MAX_LENGTH, {
    message: `Las placas no pueden exceder ${VEHICLE_PLATE_MAX_LENGTH} caracteres.`,
  })
  .refine((value) => isValidPlate(value), {
    message: "Las placas solo pueden contener letras y números.",
  });

export const vehicleSchema = z.object({
  vehicleTypeId: z
    .union([z.number(), z.string()])
    .transform((value) => (typeof value === "string" ? Number(value.trim()) : value))
    .refine((value) => Number.isInteger(value) && value > 0, {
      message: "Selecciona un tipo de vehículo.",
    }),
  brand: productNameSchema({
    max: VEHICLE_BRAND_MAX_LENGTH,
    requiredMessage: "La marca es obligatoria.",
    tooLongMessage: `La marca no puede exceder ${VEHICLE_BRAND_MAX_LENGTH} caracteres.`,
    unsafeMessage: "La marca solo admite letras, números, espacios y . - ' & / +",
  }),
  model: productNameSchema({
    max: VEHICLE_MODEL_MAX_LENGTH,
    requiredMessage: "El modelo es obligatorio.",
    tooLongMessage: `El modelo no puede exceder ${VEHICLE_MODEL_MAX_LENGTH} caracteres.`,
    unsafeMessage: "El modelo solo admite letras, números, espacios y . - ' & / +",
  }),
  color: z
    .string({ error: "El color es obligatorio." })
    .trim()
    .min(1, "El color es obligatorio.")
    .refine(isColorOption, "Elige un color de la lista."),
  plate: z
    .union([z.string(), z.null(), z.undefined()])
    .optional()
    .transform((value) => (typeof value === "string" ? value : null)),
  photoUrl: z
    .union([z.string(), z.null(), z.undefined()])
    .optional()
    .transform((value) => (typeof value === "string" ? value.trim() : ""))
    .refine((value) => value === "" || isValidPhotoUrl(value), {
      message: "Ingresa una URL válida (http:// o https://) para la fotografía.",
    })
    .transform((value) => (value === "" ? null : value)),
});

export type VehicleField = keyof z.input<typeof vehicleSchema>;
export type VehicleInput = z.input<typeof vehicleSchema>;
export type ValidatedVehicleData = z.output<typeof vehicleSchema>;

/** Valida y normaliza las placas según si el tipo de vehículo las exige. */
export function validateVehiclePlate(
  rawPlate: string | null | undefined,
  requiresPlate: boolean,
): string | null {
  if (!requiresPlate) {
    return resolveVehiclePlate(rawPlate, false);
  }
  const parsed = requiredPlateSchema.safeParse(rawPlate ?? "");
  if (!parsed.success) {
    throw new InputError<VehicleField>({
      plate: parsed.error.issues[0]?.message ?? "Las placas no son válidas.",
    });
  }
  return parsed.data;
}
