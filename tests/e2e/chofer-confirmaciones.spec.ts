/**
 * Flujo completo del chofer con confirmaciones del administrador (ronda 2):
 * declara muelle → admin confirma llegada → abordaje → chofer solicita salida →
 * admin confirma salida → en tránsito → terminar viaje → por confirmar llegada en el otro muelle.
 * Usa dos contextos de navegador simultáneos (chofer y admin).
 */
import { execSync } from "node:child_process";

import { expect, test } from "@playwright/test";

import { login, loginFromAuthorizedComputer } from "./auth-helpers";

const DRIVER = { email: "chofer.flujo@pasolanchas.test", password: "Flujo-2026-lancha" };

test("chofer declara muelle, admin confirma llegada y salida, termina en el otro muelle", async ({
  browser,
}) => {
  test.setTimeout(180_000);
  execSync("npx tsx scripts/dev-e2e-flujo.ts", { encoding: "utf8" });

  const driverContext = await browser.newContext();
  const driver = await driverContext.newPage();
  const adminContext = await browser.newContext();
  const admin = await adminContext.newPage();

  // 1. El chofer entra y declara que está en Coatzacoalcos.
  await driver.goto("/login");
  await login(driver, DRIVER.email, DRIVER.password);
  await expect(driver).toHaveURL(/\/chofer/);
  await expect(driver.getByText("¿En qué muelle estás?")).toBeVisible();
  await driver.getByRole("button", { name: /Estoy en Coatzacoalcos/i }).click();
  await expect(driver.getByText("Por confirmar llegada")).toBeVisible();
  await expect(driver.getByText(/Esperando que el admin de Coatzacoalcos/i)).toBeVisible();

  // 2. El admin de Coatzacoalcos ve la solicitud en "Por confirmar" y confirma la llegada.
  await admin.goto("/login");
  await loginFromAuthorizedComputer(admin, "admin.coa@pasolanchas.test");
  await expect(admin).toHaveURL(/\/admin/);
  await admin.goto("/admin/operacion");
  await expect(admin.getByRole("heading", { name: "Por confirmar" })).toBeVisible();
  await admin.getByRole("button", { name: "Confirmar llegada" }).first().click();

  // 3. El chofer pasa a "Abordando" y solicita salida.
  await expect(driver.getByRole("button", { name: "Solicitar salida" })).toBeVisible({
    timeout: 15_000,
  });
  driver.on("dialog", (dialog) => dialog.accept());
  await driver.getByRole("button", { name: "Solicitar salida" }).click();
  await expect(driver.getByText("Esperando confirmación del admin…")).toBeVisible();

  // 4. El admin confirma la salida en Operación.
  await admin.reload();
  await expect(admin.getByRole("button", { name: "Confirmar salida" }).first()).toBeVisible();
  await admin.getByRole("button", { name: "Confirmar salida" }).first().click();

  // 5. El chofer pasa a "Viaje en tránsito" y termina el viaje.
  await expect(driver.getByRole("heading", { name: "Viaje en tránsito" })).toBeVisible({
    timeout: 15_000,
  });
  await driver.getByRole("button", { name: "Terminar viaje" }).click();
  await expect(driver.getByRole("heading", { name: "Viaje terminado" })).toBeVisible();
  await expect(driver.getByText(/Por confirmar llegada en Villa Allende/i)).toBeVisible();

  // 6. Al regresar a Mis embarcaciones, queda "Por confirmar llegada" en Villa Allende.
  await driver.getByRole("button", { name: "Ir a mis embarcaciones" }).click();
  await expect(driver.getByText("Por confirmar llegada")).toBeVisible();
  await expect(driver.getByText(/Esperando que el admin de Villa Allende/i)).toBeVisible();

  await Promise.all([driverContext.close(), adminContext.close()]);
});
