import { z } from "zod";

import { PASSWORD_MAX_LENGTH } from "@/domain/auth/password-policy";
import { emailValidator, sharedPasswordSchema } from "@/domain/shared/validators";

/** Correo escrito por el usuario: se normaliza y se valida. */
export const emailSchema = emailValidator({ maxLength: 120 });

/** Contraseña nueva: aplica la política de `password-policy.ts`. */
export const newPasswordSchema = sharedPasswordSchema;

/** Contraseña nueva escrita dos veces: las dos deben coincidir. */
export const confirmedPasswordSchema = {
  password: newPasswordSchema,
  confirmPassword: z.string().max(PASSWORD_MAX_LENGTH + 1),
};

export const PASSWORDS_DIFFER = "Las contraseñas no coinciden.";
