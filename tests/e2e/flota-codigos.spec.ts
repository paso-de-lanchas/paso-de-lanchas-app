/**
 * Alta de flota con códigos fijos (L-NN / T-NN) y espacios compartidos de vehículos:
 * verifica el selector de código por tipo y los valores predeterminados del transbordador (15 y 10).
 */
import { expect, test } from "@playwright/test";

import { loginFromAuthorizedComputer } from "./auth-helpers";

test("el alta de embarcación muestra códigos L-NN / T-NN y espacios compartidos del transbordador", async ({
  page,
}) => {
  await page.goto("/login");
  await loginFromAuthorizedComputer(page, "superadmin@pasolanchas.test");
  await expect(page).toHaveURL(/\/superadmin/);

  await page.goto("/superadmin/flota/nueva");
  await expect(page).toHaveURL(/\/superadmin\/flota\/nueva/);

  const codeSelect = page.getByLabel(/Código/i);
  await expect(codeSelect).toBeVisible();
  const initialBoatCode = await codeSelect.inputValue();
  expect(initialBoatCode).toMatch(/^L-(0[1-9]|[1-9]\d)$/);

  // Al cambiar a Transbordador, el select cambia a códigos T-NN y aparecen los dos espacios compartidos.
  await page
    .getByRole("group", { name: "Tipo de embarcación" })
    .getByRole("button", { name: /Transbordador/i })
    .click();

  await expect(codeSelect).toHaveValue(/^T-(0[1-9]|[1-9]\d)$/);
  await expect(page.getByLabel("Autos y camionetas")).toHaveValue("15");
  await expect(page.getByLabel("Motos y bicicletas")).toHaveValue("10");
});
