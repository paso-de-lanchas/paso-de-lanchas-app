import type nodemailer from "nodemailer";
import { afterEach, describe, expect, it, vi } from "vitest";

import {
  buildTransportOptions,
  isLocalSmtpHost,
  SMTP_TIMEOUT_MS,
  SmtpConfigError,
  smtpMailer,
  validateSmtpConfig,
} from "./smtp-mailer";

afterEach(() => {
  vi.restoreAllMocks();
});

describe("smtpMailer y configuración SMTP", () => {
  it("reconoce hosts locales", () => {
    expect(isLocalSmtpHost("localhost")).toBe(true);
    expect(isLocalSmtpHost("127.0.0.1")).toBe(true);
    expect(isLocalSmtpHost("::1")).toBe(true);
    expect(isLocalSmtpHost("smtp-relay.brevo.com")).toBe(false);
  });

  it("en producción rechaza localhost o credenciales faltantes con error claro", () => {
    expect(() =>
      validateSmtpConfig({
        host: "localhost",
        port: 1025,
        from: "Paso de Lanchas <hola@ejemplo.com>",
        isProduction: true,
      }),
    ).toThrow(SmtpConfigError);

    expect(() =>
      validateSmtpConfig({
        host: "127.0.0.1",
        port: 587,
        user: "user@smtp-brevo.com",
        password: "secret",
        from: "Paso de Lanchas <hola@ejemplo.com>",
        isProduction: true,
      }),
    ).toThrow(/Configura SMTP_HOST/);

    expect(() =>
      validateSmtpConfig({
        host: "smtp-relay.brevo.com",
        port: 587,
        user: "user@smtp-brevo.com",
        password: "",
        from: "Paso de Lanchas <hola@ejemplo.com>",
        isProduction: true,
      }),
    ).toThrow(SmtpConfigError);
  });

  it("en desarrollo permite Mailpit en localhost sin usuario ni contraseña", () => {
    expect(() =>
      validateSmtpConfig({
        host: "localhost",
        port: 1025,
        from: "Paso de Lanchas <no-responder@pasolanchas.test>",
        isProduction: false,
      }),
    ).not.toThrow();
  });

  it("configura STARTTLS en puerto 587 remoto, secure en 465 y timeouts de 10 s", () => {
    const brevo = buildTransportOptions({
      host: "smtp-relay.brevo.com",
      port: 587,
      user: "12345@smtp-brevo.com",
      password: "llave-secreta",
      from: "Paso de Lanchas <hola@ejemplo.com>",
    });
    expect(brevo).toMatchObject({
      host: "smtp-relay.brevo.com",
      port: 587,
      secure: false,
      requireTLS: true,
      connectionTimeout: SMTP_TIMEOUT_MS,
      greetingTimeout: SMTP_TIMEOUT_MS,
      socketTimeout: SMTP_TIMEOUT_MS,
    });

    const smtps = buildTransportOptions({
      host: "smtp-relay.brevo.com",
      port: 465,
      user: "12345@smtp-brevo.com",
      password: "llave-secreta",
      from: "Paso de Lanchas <hola@ejemplo.com>",
    });
    expect(smtps.secure).toBe(true);
    expect(smtps.requireTLS).toBe(false);

    const local = buildTransportOptions({
      host: "localhost",
      port: 1025,
      from: "Paso de Lanchas <no-responder@pasolanchas.test>",
    });
    expect(local.secure).toBe(false);
    expect(local.requireTLS).toBe(false);
    expect(local.auth).toBeUndefined();
  });

  it("valida de forma diferida al enviar y registra fallos sin exponer contraseña ni contenido", async () => {
    const errorSpy = vi.spyOn(console, "error").mockImplementation(() => {});
    const sendMail = vi.fn().mockRejectedValue(
      Object.assign(new Error("Authentication failed"), {
        code: "EAUTH",
        responseCode: 535,
        command: "AUTH PLAIN",
      }),
    );
    const createTransport = vi.fn().mockReturnValue({
      sendMail,
    }) as unknown as typeof nodemailer.createTransport;

    // No falla al crear el mailer aunque sea producción sin configurar.
    const lazyBroken = smtpMailer(
      {
        host: "localhost",
        port: 1025,
        from: "Paso de Lanchas <hola@ejemplo.com>",
        isProduction: true,
      },
      { createTransport },
    );
    expect(createTransport).not.toHaveBeenCalled();

    await expect(
      lazyBroken.send({
        to: "pasajero@ejemplo.com",
        subject: "Enlace secreto",
        text: "token-muy-secreto",
        html: "<p>token-muy-secreto</p>",
      }),
    ).rejects.toThrow(SmtpConfigError);

    const mailer = smtpMailer(
      {
        host: "smtp-relay.brevo.com",
        port: 587,
        user: "12345@smtp-brevo.com",
        password: "MI-LLAVE-SUPER-SECRETA",
        from: "Paso de Lanchas <hola@ejemplo.com>",
        isProduction: true,
      },
      { createTransport },
    );

    await expect(
      mailer.send({
        to: "pasajero@ejemplo.com",
        subject: "Enlace secreto",
        text: "token-muy-secreto",
        html: "<p>token-muy-secreto</p>",
      }),
    ).rejects.toThrow("Authentication failed");

    const logged = JSON.stringify(errorSpy.mock.calls);
    expect(logged).toContain("EAUTH");
    expect(logged).toContain("smtp-relay.brevo.com");
    expect(logged).not.toContain("MI-LLAVE-SUPER-SECRETA");
    expect(logged).not.toContain("token-muy-secreto");
    expect(logged).not.toContain("pasajero@ejemplo.com");
  });
});
