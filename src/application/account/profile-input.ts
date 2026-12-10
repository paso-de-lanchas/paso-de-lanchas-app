import { z } from "zod";

import { optionalMexicanPhoneSchema, personNameSchema } from "@/domain/shared/validators";

export const updateProfileSchema = z.object({
  fullName: personNameSchema({
    min: 2,
    max: 80,
    requiredMessage: "El nombre completo es obligatorio",
    tooLongMessage: "El nombre no puede exceder 80 caracteres",
  }),
  phone: optionalMexicanPhoneSchema("El número de celular debe tener exactamente 10 dígitos"),
});

export type UpdateProfileInput = z.infer<typeof updateProfileSchema>;
