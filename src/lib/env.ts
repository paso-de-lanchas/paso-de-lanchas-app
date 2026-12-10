import { z } from "zod";

import { type SmtpConfig, validateSmtpConfig } from "@/infrastructure/auth/smtp-mailer";

const emptyToUndefined = (v: unknown) => (typeof v === "string" && v.trim() === "" ? undefined : v);

// Variables de entorno del servidor, validadas al arrancar. Si falta una obligatoria,
// la app falla de inmediato con un mensaje claro en vez de fallar a la mitad de un cobro.
// Cuando agregues una variable: agrégala aquí, en .env.example y en Vercel.
const serverEnvSchema = z
  .object({
    NODE_ENV: z.enum(["development", "test", "production"]).default("development"),
    DATABASE_URL: z.url({ message: "DATABASE_URL debe ser una URL de PostgreSQL" }),
    APP_URL: z.url().default("http://localhost:3000"),
    AUTH_SECRET: z.string().optional(),
    QR_SIGNING_SECRET: z.preprocess(
      (v) => (v === "" ? undefined : v),
      z.string().min(32).optional(),
    ),
    SMTP_HOST: z.preprocess(emptyToUndefined, z.string().trim().default("localhost")),
    SMTP_PORT: z.preprocess(emptyToUndefined, z.coerce.number().int().positive().default(1025)),
    SMTP_USER: z.preprocess(emptyToUndefined, z.string().trim().optional()),
    SMTP_PASSWORD: z.preprocess((v) => (v === "" ? undefined : v), z.string().optional()),
    MAIL_FROM: z.preprocess(
      emptyToUndefined,
      z.string().trim().default("Paso de Lanchas <no-responder@pasolanchas.test>"),
    ),
    MP_MODE: z.preprocess(emptyToUndefined, z.enum(["sandbox", "production"]).default("sandbox")),
    MP_ACCESS_TOKEN: z.preprocess(emptyToUndefined, z.string().trim().optional()),
    MP_WEBHOOK_SECRET: z.preprocess(emptyToUndefined, z.string().trim().optional()),
    BLOB_READ_WRITE_TOKEN: z.preprocess(emptyToUndefined, z.string().trim().optional()),
    // Conexión nueva de Vercel Blob: Vercel crea BLOB_STORE_ID y autentica con OIDC (sin token).
    BLOB_STORE_ID: z.preprocess(emptyToUndefined, z.string().trim().optional()),
    VAPID_PUBLIC_KEY: z.preprocess(emptyToUndefined, z.string().trim().optional()),
    VAPID_PRIVATE_KEY: z.preprocess(emptyToUndefined, z.string().trim().optional()),
    // Se valida al enviar (`isWebPushConfigured`): un valor mal escrito solo desactiva el push,
    // no impide que la app arranque.
    VAPID_SUBJECT: z.preprocess(emptyToUndefined, z.string().trim().optional()),
    SENTRY_DSN: z.string().optional(),
  })
  .superRefine((data, ctx) => {
    if (data.NODE_ENV === "production" && !data.QR_SIGNING_SECRET) {
      ctx.addIssue({
        code: "custom",
        path: ["QR_SIGNING_SECRET"],
        message: "es obligatoria en producción (mínimo 32 caracteres)",
      });
    }
  });
export type ServerEnv = z.infer<typeof serverEnvSchema>;

function loadEnv(): ServerEnv {
  const parsed = serverEnvSchema.safeParse(process.env);
  if (!parsed.success) {
    const issues = parsed.error.issues.map((i) => `  - ${i.path.join(".")}: ${i.message}`);
    throw new Error(
      `Variables de entorno inválidas (revisa tu .env.local contra .env.example):\n${issues.join("\n")}`,
    );
  }
  return parsed.data;
}

export const env = loadEnv();

/**
 * Configuración SMTP validada de forma diferida (al momento de enviar), para que `next build`
 * y el arranque de la app no fallen si SMTP aún no está configurado en producción.
 */
export function getSmtpConfig(): SmtpConfig {
  const config: SmtpConfig = {
    host: env.SMTP_HOST,
    port: env.SMTP_PORT,
    user: env.SMTP_USER,
    password: env.SMTP_PASSWORD,
    from: env.MAIL_FROM,
    isProduction: env.NODE_ENV === "production",
  };
  validateSmtpConfig(config);
  return config;
}
