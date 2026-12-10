/**
 * Registro de pasajero con verificación de correo (issue #6). El correo se lee de Mailpit
 * (http://localhost:8025): requiere `docker compose up -d`.
 */
import { expect, test } from "@playwright/test";

import { readLatestEmail } from "./support";

test("un pasajero se registra, confirma su correo e inicia sesión", async ({ page, request }) => {
  const email = `pasajero-${Date.now()}@pasolanchas.test`;
  const password = "lancha2026";

  await page.goto("/registro");
  await page.getByLabel("Nombre completo").fill("Pasajera Nueva");
  await page.getByLabel("Correo electrónico").fill(email);
  await page.getByLabel("Celular").fill("921 123 4567");
  await page.getByLabel("Contraseña", { exact: true }).fill(password);
  await page.getByLabel("Leí y acepto el aviso de privacidad").check();
  await page.getByRole("button", { name: "Crear cuenta" }).click();
  await expect(page.getByText("Revisa tu correo")).toBeVisible();

  // Sin confirmar, todavía no puede entrar.
  await page.goto("/login");
  await page.getByLabel("Correo electrónico").fill(email);
  await page.getByLabel("Contraseña", { exact: true }).fill(password);
  await page.getByRole("button", { name: "Iniciar sesión" }).click();
  await expect(page.getByText("Confirma tu correo con el enlace")).toBeVisible();

  const text = await readLatestEmail(request, email);
  const link = text.match(/https?:\/\/\S+\/verificar-correo\?token=\S+/)?.[0];
  expect(link).toBeTruthy();

  await page.goto(link!);
  await expect(page).toHaveURL(/\/login\?verificacion=ok$/);
  expect(page.url()).not.toContain("token=");
  await expect(page.getByText("Confirmaste tu correo. Ya puedes iniciar sesión.")).toBeVisible();

  // El mismo enlace ya no sirve y no deja el token en la URL.
  await page.goto(link!);
  await expect(page).toHaveURL(/\/login\?verificacion=usado$/);
  expect(page.url()).not.toContain("token=");
  await expect(page.getByText(/Tu correo ya está confirmado/)).toBeVisible();

  await page.getByLabel("Correo electrónico").fill(email);
  await page.getByLabel("Contraseña", { exact: true }).fill(password);
  await page.getByRole("button", { name: "Iniciar sesión" }).click();
  await expect(page).toHaveURL(/\/pasajero$/);
});

test("el registro mantiene deshabilitado el botón con datos inválidos y lo habilita al corregirlos", async ({
  page,
}) => {
  await page.goto("/registro");
  const submitButton = page.getByRole("button", { name: "Crear cuenta" });

  await expect(submitButton).toBeDisabled();
  await expect(page.getByText("Para continuar:")).toBeVisible();
  await expect(page.getByText("Falta nombre completo.")).toBeVisible();

  await page.getByLabel("Nombre completo").fill("Ana Pérez");
  await page.getByLabel("Correo electrónico").fill("ana@pasolanchas.test");
  await page.getByLabel("Celular").fill("12345");
  await page.getByLabel("Contraseña", { exact: true }).fill("soloLetras");
  await page.getByLabel("Leí y acepto el aviso de privacidad").check();

  await expect(submitButton).toBeDisabled();
  await expect(page.getByText(/^Celular:/)).toBeVisible();
  await expect(page.getByLabel("Nombre completo")).toHaveValue("Ana Pérez");

  await page.getByLabel("Celular").fill("921 123 4567");
  await page.getByLabel("Contraseña", { exact: true }).fill("lancha2026");

  await expect(submitButton).toBeEnabled();
});

test("con un correo ya registrado la respuesta es la misma", async ({ page }) => {
  await page.goto("/registro");
  await page.getByLabel("Nombre completo").fill("Alguien");
  await page.getByLabel("Correo electrónico").fill("pasajero@pasolanchas.test");
  await page.getByLabel("Celular").fill("9211234567");
  await page.getByLabel("Contraseña", { exact: true }).fill("lancha2026");
  await page.getByLabel("Leí y acepto el aviso de privacidad").check();
  await page.getByRole("button", { name: "Crear cuenta" }).click();
  await expect(page.getByText("Revisa tu correo")).toBeVisible();
});
