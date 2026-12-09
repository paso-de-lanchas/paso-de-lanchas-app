import { expect, test } from "@playwright/test";

import { login } from "./auth-helpers";

/**
 * Formulario de vehículos del pasajero: la placa no pierde letras al teclearla (antes se comía la
 * tercera cuando el formulario pasaba a ser válido), el color se elige de una lista y el botón
 * deshabilitado explica qué falta.
 */
test("la placa conserva cada letra y el botón explica qué falta", async ({ page }) => {
  await page.goto("/login");
  await login(page, "pasajero@pasolanchas.test");
  await expect(page).toHaveURL(/\/pasajero$/);
  await page.goto("/pasajero/vehiculos");
  await page.getByRole("button", { name: "Agregar vehículo" }).click();

  const submit = page.getByRole("button", { name: "Guardar vehículo" });
  await expect(submit).toBeDisabled();
  await expect(page.getByText("Para continuar:")).toBeVisible();

  await page.getByLabel("Marca").fill("Toyota");
  await page.getByLabel("Modelo").fill("Yaris");
  await page.getByLabel("Color").selectOption("Rojo");

  const plateInput = page.getByRole("textbox", { name: "Placas" });
  const plate = `T${Date.now().toString(36).slice(-5).toUpperCase()}`;
  await plateInput.pressSequentially(plate, { delay: 60 });
  await expect(plateInput).toHaveValue(plate);
  await expect(submit).toBeEnabled();

  await plateInput.pressSequentially(" ");
  await expect(submit).toBeDisabled();
  await expect(page.getByText(/^Placas: solo letras, números y guiones/)).toBeVisible();
  await plateInput.press("Backspace");
  await expect(submit).toBeEnabled();

  await submit.click();
  await expect(page.getByText(plate)).toBeVisible();
});

test("la bicicleta se registra sin placas", async ({ page }) => {
  await page.goto("/login");
  await login(page, "pasajero@pasolanchas.test");
  await expect(page).toHaveURL(/\/pasajero$/);
  await page.goto("/pasajero/vehiculos");
  await page.getByRole("button", { name: "Agregar vehículo" }).click();

  await page.getByRole("button", { name: "Bicicleta" }).click();
  await expect(page.getByRole("textbox", { name: "Placas" })).toHaveCount(0);

  const model = `Ruta ${Date.now().toString(36).slice(-4).toUpperCase()}`;
  await page.getByLabel("Marca").fill("Benotto");
  await page.getByLabel("Modelo").fill(model);
  await page.getByLabel("Color").selectOption("Azul");

  const submit = page.getByRole("button", { name: "Guardar vehículo" });
  await expect(submit).toBeEnabled();
  await submit.click();
  await expect(page.getByText(model).first()).toBeVisible();
});
