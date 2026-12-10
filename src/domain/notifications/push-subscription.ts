import { z } from "zod";

const BASE64URL_REGEX = /^[A-Za-z0-9_-]+={0,2}$/;

export const pushEndpointSchema = z
  .string()
  .trim()
  .min(1, "El endpoint de suscripción es obligatorio.")
  .max(1000, "El endpoint de suscripción es demasiado largo.")
  .refine((value) => {
    try {
      const parsed = new URL(value);
      return parsed.protocol === "https:";
    } catch {
      return false;
    }
  }, "El endpoint de suscripción debe ser una URL HTTPS válida.");

export const pushSubscriptionInputSchema = z.object({
  endpoint: pushEndpointSchema,
  keys: z.object({
    p256dh: z
      .string()
      .trim()
      .min(20, "La llave p256dh no es válida.")
      .max(200, "La llave p256dh es demasiado larga.")
      .regex(BASE64URL_REGEX, "La llave p256dh debe estar en formato base64url."),
    auth: z
      .string()
      .trim()
      .min(10, "La llave auth no es válida.")
      .max(100, "La llave auth es demasiado larga.")
      .regex(BASE64URL_REGEX, "La llave auth debe estar en formato base64url."),
  }),
});

export const deletePushSubscriptionInputSchema = z.object({
  endpoint: pushEndpointSchema,
});

export type PushSubscriptionInput = z.infer<typeof pushSubscriptionInputSchema>;
export type DeletePushSubscriptionInput = z.infer<typeof deletePushSubscriptionInputSchema>;
