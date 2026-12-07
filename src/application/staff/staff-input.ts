import { z } from "zod";

import type { StaffArea } from "@/domain/auth/staff-area";
import { mexicanPhoneSchema, shortTextSchema, uuidSchema } from "@/domain/shared/validators";
import {
  ACCOUNT_STATUSES,
  EFFECTIVE_STAFF_STATUSES,
  STAFF_ROLES,
  STAFF_STATUS_CHANGES,
} from "@/domain/staff/staff-rules";

import { emailSchema } from "../auth/password-schema";

/** Área del administrador o computadora: vacío = General (null), BOAT = Lanchas, FERRY = Transbordador. */
export const vesselScopeInputSchema = z
  .enum(["", "BOAT", "FERRY"], {
    error: "Elige un área válida (General, Lanchas o Transbordador).",
  })
  .optional()
  .default("")
  .transform((value): StaffArea => (value === "" ? null : value));

/** Alta de una cuenta del personal (RF-116, RF-117). */
export const newStaffSchema = z
  .object({
    fullName: shortTextSchema({
      min: 3,
      max: 80,
      requiredMessage: "Escribe el nombre completo.",
      tooLongMessage: "El nombre es demasiado largo.",
    }),
    email: emailSchema,
    phone: mexicanPhoneSchema("Escribe el celular a 10 dígitos."),
    role: z.enum(STAFF_ROLES, { error: "Elige si es administrador o chofer." }),
    dockId: z
      .string()
      .trim()
      .optional()
      .transform((value) => value || null)
      .pipe(uuidSchema("Elige un muelle.").nullable()),
    vesselScope: vesselScopeInputSchema,
  })
  .superRefine((data, ctx) => {
    if (data.role === "ADMIN" && !data.dockId) {
      ctx.addIssue({
        code: "custom",
        path: ["dockId"],
        message: "El administrador necesita un muelle.",
      });
    }
  });

export interface NewStaffInput {
  fullName: string;
  email: string;
  phone: string;
  role: string;
  dockId?: string;
  vesselScope?: string;
}
export type NewStaffField = keyof NewStaffInput;

/** Filtros de la lista del personal: un valor desconocido se ignora (muestra todos). */
export const staffFilterSchema = z.object({
  role: z.enum(STAFF_ROLES).optional().catch(undefined),
  status: z.enum(ACCOUNT_STATUSES).optional().catch(undefined),
  effectiveStatus: z.enum(EFFECTIVE_STAFF_STATUSES).optional().catch(undefined),
  search: z
    .string()
    .trim()
    .max(120)
    .optional()
    .transform((v) => (v && v.length > 0 ? v : undefined))
    .catch(undefined),
});

export const staffIdSchema = z.uuid();

/** Desactivar o reactivar; cualquier otro valor (vacío o manipulado) se rechaza. */
export const staffStatusChangeSchema = z.enum(STAFF_STATUS_CHANGES);
