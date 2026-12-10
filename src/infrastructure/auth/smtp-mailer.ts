import nodemailer from "nodemailer";

import type { Mailer } from "@/application/auth/ports";

const LOCAL_SMTP_HOSTS = new Set(["localhost", "127.0.0.1", "::1"]);

/** Tiempos de espera (~10 s) para evitar que una petición se quede colgada si SMTP no responde. */
export const SMTP_TIMEOUT_MS = 10_000;

export const SMTP_PRODUCTION_CONFIG_MESSAGE =
  "Configura SMTP_HOST, SMTP_USER, SMTP_PASSWORD y MAIL_FROM en Vercel para enviar correos en " +
  "producción (no se puede usar localhost ni credenciales vacías).";

export interface SmtpConfig {
  host: string;
  port: number;
  user?: string;
  password?: string;
  from: string;
  /** Por defecto se evalúa con `process.env.NODE_ENV === "production"`. */
  isProduction?: boolean;
}

/** Error de configuración SMTP (p. ej. falta configurar Brevo en producción). */
export class SmtpConfigError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "SmtpConfigError";
  }
}

export function isLocalSmtpHost(host: string): boolean {
  return LOCAL_SMTP_HOSTS.has(host.trim().toLowerCase());
}

/**
 * Valida la configuración SMTP al momento de enviar (lazy), sin bloquear el arranque ni `next build`.
 */
export function validateSmtpConfig(config: SmtpConfig): void {
  const isProduction = config.isProduction ?? process.env.NODE_ENV === "production";
  const isNextBuild = process.env.NEXT_PHASE === "phase-production-build";
  const host = config.host.trim();
  const from = config.from.trim();

  if (!host || !from) {
    throw new SmtpConfigError(SMTP_PRODUCTION_CONFIG_MESSAGE);
  }

  if (isProduction && !isNextBuild) {
    if (isLocalSmtpHost(host) || !config.user?.trim() || !config.password) {
      throw new SmtpConfigError(SMTP_PRODUCTION_CONFIG_MESSAGE);
    }
  }
}

export function buildTransportOptions(config: SmtpConfig) {
  const host = config.host.trim();
  const isLocal = isLocalSmtpHost(host);
  const secure = config.port === 465;

  return {
    host,
    port: config.port,
    secure,
    // En 587 (p. ej. Brevo) exige STARTTLS cuando no es un servidor local como Mailpit.
    requireTLS: !secure && !isLocal,
    auth: config.user?.trim()
      ? { user: config.user.trim(), pass: config.password ?? "" }
      : undefined,
    connectionTimeout: SMTP_TIMEOUT_MS,
    greetingTimeout: SMTP_TIMEOUT_MS,
    socketTimeout: SMTP_TIMEOUT_MS,
  };
}

function logSmtpFailure(host: string, port: number, error: unknown): void {
  const err = error as {
    name?: unknown;
    code?: unknown;
    responseCode?: unknown;
    command?: unknown;
    message?: unknown;
  };
  // Nunca registra contraseñas, destinatarios ni contenido del correo.
  console.error("SMTP: falló el envío de correo", {
    host,
    port,
    name: typeof err?.name === "string" ? err.name : "Error",
    code: typeof err?.code === "string" ? err.code : undefined,
    responseCode: typeof err?.responseCode === "number" ? err.responseCode : undefined,
    command: typeof err?.command === "string" ? err.command : undefined,
    reason: typeof err?.message === "string" ? err.message : "Error desconocido al enviar correo",
  });
}

export interface SmtpMailerOptions {
  createTransport?: typeof nodemailer.createTransport;
}

/**
 * Envía correos por SMTP. En local va a Mailpit (http://localhost:8025): ningún correo sale
 * a internet. En producción usa el proveedor configurado en las variables SMTP_* (Brevo).
 * Valida la configuración y crea el transporte de forma diferida al primer envío.
 */
export function smtpMailer(
  configOrGetter: SmtpConfig | (() => SmtpConfig),
  options?: SmtpMailerOptions,
): Mailer {
  const createTransport = options?.createTransport ?? nodemailer.createTransport;
  let transport: ReturnType<typeof nodemailer.createTransport> | null = null;

  return {
    async send(message) {
      let config: SmtpConfig | null = null;
      try {
        config = typeof configOrGetter === "function" ? configOrGetter() : configOrGetter;
        validateSmtpConfig(config);
        transport ??= createTransport(buildTransportOptions(config));
        await transport.sendMail({ from: config.from.trim(), ...message });
      } catch (error) {
        logSmtpFailure(config?.host ?? "desconocido", config?.port ?? 0, error);
        throw error;
      }
    },
  };
}
