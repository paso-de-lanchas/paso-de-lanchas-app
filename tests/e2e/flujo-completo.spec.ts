/**
 * Recorrido completo del MVP (#71): registro → recarga → QR → fila y abordaje → escaneo con cobro
 * y lugar → el chofer inicia y termina el viaje (con salida de regreso) → el pasajero ve su viaje
 * y su saldo. Corre al final y sola (proyecto "flujo" en playwright.config.ts) porque usa el
 * abordaje de Coatzacoalcos. Requiere `docker compose up -d` (Mailpit).
 */
import { execSync } from "node:child_process";

import { expect, test, type Page } from "@playwright/test";

import { login, loginFromAuthorizedComputer } from "./auth-helpers";
import { readLatestEmail } from "./support";

const DRIVER = { email: "chofer.flujo@pasolanchas.test", password: "Flujo-2026-lancha" };

async function adminPage(page: Page) {
  await page.goto("/login");
  await loginFromAuthorizedComputer(page, "admin.coa@pasolanchas.test");
  await expect(page).toHaveURL(/\/admin/);
}

test("recorrido completo: del registro al viaje terminado", async ({ browser, request }) => {
  test.setTimeout(240_000);
  execSync("npx tsx scripts/dev-e2e-flujo.ts", { encoding: "utf8" });

  const email = `flujo-${Date.now()}@pasolanchas.test`;
  const password = "lancha2026";
  const passengerContext = await browser.newContext();
  const passenger = await passengerContext.newPage();
  const staffContext = await browser.newContext();
  const admin = await staffContext.newPage();

  // 1. El pasajero se registra y confirma su correo.
  await passenger.goto("/registro");
  await passenger.getByLabel("Nombre completo").fill("Pasajera de punta a punta");
  await passenger.getByLabel("Correo electrónico").fill(email);
  await passenger.getByLabel("Celular").fill("921 555 0199");
  await passenger.getByLabel("Contraseña", { exact: true }).fill(password);
  await passenger.getByLabel("Leí y acepto el aviso de privacidad").check();
  await passenger.getByRole("button", { name: "Crear cuenta" }).click();
  await expect(passenger.getByText("Revisa tu correo")).toBeVisible();
  const mail = await readLatestEmail(request, email);
  const link = mail.match(/https?:\/\/\S+\/verificar-correo\?token=\S+/)?.[0];
  expect(link).toBeTruthy();
  await passenger.goto(link!);
  await expect(passenger).toHaveURL(/\/login\?verificacion=ok$/);
  await expect(
    passenger.getByText("Confirmaste tu correo. Ya puedes iniciar sesión."),
  ).toBeVisible();

  // 2. El admin le recarga $50 en efectivo.
  await adminPage(admin);
  await admin.goto("/admin/recargas");
  await admin.getByLabel("Correo o celular del pasajero").fill(email);
  await admin.getByRole("button", { name: "Buscar pasajero" }).click();
  await expect(admin.getByRole("heading", { name: "Pasajera de punta a punta" })).toBeVisible();
  await admin.locator("#cash-top-up-amount").fill("50");
  await admin.getByRole("button", { name: "Registrar recarga" }).click();
  await expect(admin.getByRole("status")).toContainText("Recarga");

  // 3. El admin forma la lancha FLUJO-01 en Coatzacoalcos: abre su abordaje.
  await admin.goto("/admin/operacion");
  const form = admin
    .locator("section", { has: admin.getByRole("heading", { name: "Formar embarcación en fila" }) })
    .locator("form");
  await form
    .locator("select")
    .first()
    .selectOption({ label: "FLUJO-01 — Lancha de punta a punta (Lancha · 12 pax)" });
  await form.locator("select").nth(1).selectOption({ label: "VAL — Villa Allende" });
  await admin.getByRole("button", { name: /agregar a la fila/i }).click();
  await expect(
    admin
      .getByRole("region", { name: "Operación de Lanchas" })
      .getByRole("button", { name: /cerrar abordaje/i }),
  ).toBeVisible();

  // 4. El pasajero entra y abre su QR (se genera en el celular).
  await passenger.goto("/login");
  await login(passenger, email, password);
  await expect(passenger).toHaveURL(/\/pasajero/);
  await passenger.goto("/pasajero/qr");
  const qrBox = passenger.locator("[data-qr]");
  await expect(qrBox).toBeVisible({ timeout: 20_000 });
  const qr = (await qrBox.getAttribute("data-qr"))!;
  expect(qr).toMatch(/^PL1\./);

  // 5. El admin escanea el QR: cobra $10 y asigna el lugar 1.
  await admin.goto("/admin/taquilla");
  await expect(
    admin
      .getByRole("region", { name: "Embarcación abordando" })
      .getByText("Lancha de punta a punta"),
  ).toBeVisible();
  const qrField = admin.getByRole("textbox", { name: /código qr/i });
  await qrField.fill(qr);
  await qrField.press("Enter");
  await admin.getByRole("button", { name: "Cobrar 1 boleto" }).click();
  const boarded = admin.getByRole("status", { name: "Abordaje registrado" });
  await expect(boarded).toContainText("Pasajera de punta a punta");
  await expect(boarded).toContainText("Lugar 1");

  // 5b. Sin recargar, el QR del pasajero cambia solo a la confirmación del abordaje.
  await expect(passenger.getByRole("heading", { name: "¡Listo, abordaste!" })).toBeVisible({
    timeout: 15_000,
  });
  await expect(passenger.getByText("Tu lugar", { exact: true })).toBeVisible();

  // 6. El chofer solicita salida, el admin la confirma en Operación y el chofer termina el viaje.
  const driverContext = await browser.newContext();
  const driver = await driverContext.newPage();
  await driver.goto("/login");
  await login(driver, DRIVER.email, DRIVER.password);
  await expect(driver).toHaveURL(/\/chofer/);
  await expect(driver.getByRole("heading", { name: "Mis embarcaciones" })).toBeVisible();
  await expect(driver.getByRole("heading", { name: "Lancha de punta a punta" })).toBeVisible();
  await expect(driver.getByText("Abordando")).toBeVisible();
  // Acepta la confirmación al solicitar salida con lugares libres y al terminar antes del cruce típico.
  driver.on("dialog", (dialog) => dialog.accept());
  await driver.getByRole("button", { name: "Solicitar salida" }).click();
  await expect(driver.getByText("Esperando confirmación del admin…")).toBeVisible();

  // 6a. El admin confirma la salida en /admin/operacion.
  await admin.goto("/admin/operacion");
  await expect(admin.getByRole("heading", { name: "Por confirmar" })).toBeVisible();
  await admin.getByRole("button", { name: "Confirmar salida" }).first().click();

  // 6b. El chofer pasa a "Viaje en tránsito" y termina el cruce.
  await expect(driver.getByRole("heading", { name: "Viaje en tránsito" })).toBeVisible({
    timeout: 15_000,
  });
  await expect(driver.getByRole("button", { name: "Terminar viaje" })).toBeVisible();
  await driver.getByRole("button", { name: "Terminar viaje" }).click();
  await expect(driver.getByRole("button", { name: "Terminar viaje" })).toHaveCount(0);
  await expect(driver.getByRole("heading", { name: "Viaje terminado" })).toBeVisible();
  await expect(driver.getByText("Villa Allende → Coatzacoalcos")).toBeVisible();
  await driver.getByRole("button", { name: "Ir a mis embarcaciones" }).click();
  await expect(driver.getByRole("heading", { name: "Mis embarcaciones" })).toBeVisible();
  await expect(driver.getByText("Por confirmar llegada")).toBeVisible();
  await expect(driver.getByText("Mis viajes de hoy")).toBeVisible();

  // 6b. Sin recargar, el pasajero ve que su viaje terminó ("¡Llegaste a Villa Allende!") y puede cerrarlo.
  await expect(passenger.getByRole("heading", { name: /¡Llegaste a Villa Allende!/ })).toBeVisible({
    timeout: 15_000,
  });
  await passenger.getByRole("button", { name: "Listo" }).click();

  // 7. El pasajero ve su viaje y su saldo descontado.
  await passenger.goto("/pasajero/viajes");
  await expect(passenger.getByRole("heading", { name: "Mis viajes" })).toBeVisible();
  await expect(passenger.getByText("Lugar #1")).toBeVisible();
  await passenger.goto("/pasajero/saldo");
  // El historial también muestra "saldo $40.00" junto a cada movimiento: se busca en la tarjeta.
  await expect(
    passenger.getByRole("region", { name: "Saldo actual" }).getByText("$40.00"),
  ).toBeVisible();

  await Promise.all([passengerContext.close(), staffContext.close(), driverContext.close()]);
});
