import { smtpMailer } from "@/infrastructure/auth/smtp-mailer";
import { getSmtpConfig } from "@/lib/env";

/** Correo de la app por SMTP (Mailpit en local, Brevo en producción). Solo se usa en el servidor. */
export const mailer = smtpMailer(getSmtpConfig);
