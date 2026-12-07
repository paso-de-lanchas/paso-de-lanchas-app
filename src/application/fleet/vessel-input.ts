import { z } from "zod";

import { isSafeStoragePathname } from "@/domain/files/image-validation";
import { VEHICLE_SPACES } from "@/domain/fleet/vehicle-space";
import { VESSEL_KINDS, VESSEL_STATUSES } from "@/domain/fleet/vessel";
import {
  VESSEL_CODE_MAX_LENGTH,
  VESSEL_COLOR_MAX_LENGTH,
  VESSEL_NAME_MAX_LENGTH,
  VESSEL_PASSENGER_CAPACITY_MAX,
  VESSEL_PASSENGER_CAPACITY_MIN,
  VESSEL_REGISTRATION_MAX_LENGTH,
  VESSEL_VEHICLE_CAPACITY_MAX,
  VESSEL_VEHICLE_CAPACITY_MIN,
} from "@/domain/shared/input-limits";
import { shortTextSchema } from "@/domain/shared/validators";

export const vehicleCapacitySchema = z.object({
  space: z.enum(VEHICLE_SPACES),
  capacity: z
    .number()
    .int("La capacidad vehicular debe ser un número entero.")
    .min(VESSEL_VEHICLE_CAPACITY_MIN, "La capacidad vehicular no puede ser negativa.")
    .max(
      VESSEL_VEHICLE_CAPACITY_MAX,
      `La capacidad de vehículos no puede exceder ${VESSEL_VEHICLE_CAPACITY_MAX}.`,
    ),
});

export const vesselFormSchema = z.object({
  code: shortTextSchema({
    min: 1,
    max: VESSEL_CODE_MAX_LENGTH,
    requiredMessage: "El código es obligatorio.",
    tooLongMessage: `El código no puede exceder ${VESSEL_CODE_MAX_LENGTH} caracteres.`,
  }),
  name: shortTextSchema({
    min: 1,
    max: VESSEL_NAME_MAX_LENGTH,
    requiredMessage: "El nombre es obligatorio.",
    tooLongMessage: `El nombre no puede exceder ${VESSEL_NAME_MAX_LENGTH} caracteres.`,
  }),
  kind: z.enum(VESSEL_KINDS),
  registration: shortTextSchema({
    min: 1,
    max: VESSEL_REGISTRATION_MAX_LENGTH,
    requiredMessage: "La matrícula es obligatoria.",
    tooLongMessage: `La matrícula no puede exceder ${VESSEL_REGISTRATION_MAX_LENGTH} caracteres.`,
  }),
  color: z
    .union([z.string(), z.null(), z.undefined()])
    .optional()
    .transform((value) => (typeof value === "string" ? value.trim() : ""))
    .refine(
      (value) => value === "" || value.length <= VESSEL_COLOR_MAX_LENGTH,
      `El color no puede exceder ${VESSEL_COLOR_MAX_LENGTH} caracteres.`,
    )
    .transform((value) => (value === "" ? null : value)),
  photoUrl: z
    .union([z.string(), z.null(), z.undefined()])
    .optional()
    .transform((value) => (typeof value === "string" ? value.trim() : ""))
    .refine(
      (value) => value === "" || (isSafeStoragePathname(value) && value.startsWith("vessels/")),
      "La fotografía de la embarcación debe subirse como archivo.",
    )
    .transform((value) => (value === "" ? null : value)),
  passengerCapacity: z
    .number()
    .int("La capacidad de pasajeros debe ser entera.")
    .min(VESSEL_PASSENGER_CAPACITY_MIN, "La capacidad de pasajeros debe ser mayor a 0.")
    .max(
      VESSEL_PASSENGER_CAPACITY_MAX,
      `La capacidad de pasajeros no puede exceder ${VESSEL_PASSENGER_CAPACITY_MAX}.`,
    ),
  vehicleCapacities: z.array(vehicleCapacitySchema).optional().default([]),
});

export const listVesselsFilterSchema = z.object({
  kind: z.enum(VESSEL_KINDS).optional(),
  status: z.enum(VESSEL_STATUSES).optional(),
});

export type VesselFormInput = z.input<typeof vesselFormSchema>;
export type ParsedVesselFormInput = z.output<typeof vesselFormSchema>;
export type ListVesselsFilterInput = z.input<typeof listVesselsFilterSchema>;
