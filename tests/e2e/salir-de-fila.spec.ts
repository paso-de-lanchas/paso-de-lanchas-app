/**
 * Flujo completo de solicitud de salir de la fila confirmada:
 * chofer en fila confirmada → no ve «Dejar de usar» ni cambio de muelle →
 * solicita salir de la fila → admin confirma en «Por confirmar» →
 * chofer vuelve a la vista sin muelle (puede elegir muelle o dejar de usar).
 */
import { execSync } from "node:child_process";

import { expect, test } from "@playwright/test";

import { login, loginFromAuthorizedComputer } from "./auth-helpers";

const DRIVER = {
  email: "chofer.salirfila@pasolanchas.test",
  password: "SalirFila-2026-lancha",
};

test("chofer en fila confirmada solicita salir de la fila y el admin la confirma", async ({
  browser,
}) => {
  test.setTimeout(180_000);
  execSync("npx tsx scripts/dev-e2e-salir-fila.ts", { encoding: "utf8" });

  const driverContext = await browser.newContext();
  const driver = await driverContext.newPage();
  const adminContext = await browser.newContext();
  const admin = await adminContext.newPage();

  // 1. El chofer entra y ve su lancha en fila confirmada sin "Dejar de usar" ni "Cambiar de muelle".
  await driver.goto("/login");
  await login(driver, DRIVER.email, DRIVER.password);
  await expect(driver).toHaveURL(/\/chofer/);
  await expect(driver.getByText("Lancha Salir Fila")).toBeVisible();
  await expect(driver.getByRole("button", { name: "Dejar de usar" })).toHaveCount(0);
  await expect(driver.getByRole("button", { name: /Cambiar de muelle/i })).toHaveCount(0);

  // 2. El chofer solicita salir de la fila y confirma en el diálogo.
  await driver.getByRole("button", { name: "Solicitar salir de la fila" }).click();
  await driver.getByRole("button", { name: "Sí, solicitar salir" }).click();
  await expect(
    driver.getByText("Esperando que el administrador confirme tu salida de la fila"),
  ).toBeVisible();

  // 3. El admin de Coatzacoalcos ve la tarjeta en "Por confirmar" y la confirma.
  await admin.goto("/login");
  await loginFromAuthorizedComputer(admin, "admin.coa@pasolanchas.test");
  await expect(admin).toHaveURL(/\/admin/);
  await admin.goto("/admin/operacion");
  await expect(admin.getByRole("heading", { name: "Por confirmar" })).toBeVisible();
  const card = admin.locator("article").filter({ hasText: "Lancha Salir Fila" }).first();
  await expect(card).toBeVisible();
  await card.getByRole("button", { name: "Confirmar salida de la fila" }).click();
  await expect(admin.getByText("Salida de la fila confirmada.")).toBeVisible();

  // 4. El chofer vuelve a la vista sin muelle y puede elegir muelle o dejar de usar.
  await expect(driver.getByText("¿En qué muelle estás?")).toBeVisible({ timeout: 15_000 });
  await expect(driver.getByRole("button", { name: "Dejar de usar" })).toBeVisible();

  await Promise.all([driverContext.close(), adminContext.close()]);
});
