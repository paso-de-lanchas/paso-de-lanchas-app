/**
 * Envía un correo de prueba con la configuración SMTP actual (variables del entorno o `.env.local`).
 *
 * Uso:
 *   npm run correo:prueba -- destino@correo.com
 *
 * Nunca imprime `SMTP_PASSWORD`.
 */
import { config } from "dotenv";

import { escapeHtml } from "../src/application/auth/emails";
import { emailSchema } from "../src/application/auth/password-schema";
import { smtpMailer } from "../src/infrastructure/auth/smtp-mailer";

config({ path: ".env.local", quiet: true });
config({ quiet: true });

async function main() {
  const rawRecipient = process.argv[2];
  const parsedEmail = emailSchema.safeParse(rawRecipient ?? "");
  if (!parsedEmail.success) {
    console.error("Uso: npm run correo:prueba -- destino@correo.com");
    process.exitCode = 1;
    return;
  }

  const to = parsedEmail.data;
  const host = (process.env.SMTP_HOST ?? "").trim() || "localhost";
  const parsedPort = Number(process.env.SMTP_PORT || "1025");
  const port = Number.isInteger(parsedPort) && parsedPort > 0 ? parsedPort : 1025;
  const user = (process.env.SMTP_USER ?? "").trim() || undefined;
  const password = process.env.SMTP_PASSWORD || undefined;
  const from =
    (process.env.MAIL_FROM ?? "").trim() || "Paso de Lanchas <no-responder@pasolanchas.test>";
  const appUrl = (process.env.APP_URL ?? "").trim() || "http://localhost:3000";

  console.log("Enviando correo de prueba…");
  console.log(`  Host:         ${host}`);
  console.log(`  Puerto:       ${port}`);
  console.log(`  Remitente:    ${from}`);
  console.log(`  Usuario SMTP: ${user ? "(configurado)" : "(sin usuario)"}`);
  console.log(`  Destinatario: ${to}`);

  const mailer = smtpMailer({
    host,
    port,
    user,
    password,
    from,
    isProduction: process.env.NODE_ENV === "production",
  });

  const sentAt = new Date().toISOString();
  await mailer.send({
    to,
    subject: "Correo de prueba · Paso de Lanchas",
    text:
      `Este es un correo de prueba enviado desde Paso de Lanchas.\n\n` +
      `APP_URL configurada: ${appUrl}\n` +
      `Fecha (UTC): ${sentAt}\n`,
    html:
      `<div style="font-family:system-ui,sans-serif;color:#0f2433;max-width:480px">` +
      `<p><strong>Correo de prueba · Paso de Lanchas</strong></p>` +
      `<p>Si recibiste este mensaje, la configuración SMTP funciona correctamente.</p>` +
      `<p style="color:#4a5b68;font-size:13px">APP_URL: ${escapeHtml(appUrl)}<br/>Fecha (UTC): ${sentAt}</p>` +
      `</div>`,
  });

  console.log("Correo de prueba enviado correctamente.");
}

main().catch((error) => {
  console.error("No se pudo enviar el correo de prueba:", (error as Error).message);
  process.exitCode = 1;
});
