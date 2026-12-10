/**
 * Área del administrador: el admin de Lanchas solo ve y opera la fila de lanchas en su computadora.
 * Solo lectura: no abre ni cierra abordajes para no chocar con otras pruebas del muelle.
 */
import { expect, test } from "@playwright/test";

import { loginFromAuthorizedComputer } from "./auth-helpers";

test("el admin de Lanchas ve solo la taquilla y la operación de lanchas", async ({ page }) => {
  await page.goto("/login");
  await loginFromAuthorizedComputer(page, "admin.coa.lanchas@pasolanchas.test");
  await expect(page).toHaveURL(/\/admin/);

  await page.goto("/admin/taquilla");
  await expect(page.getByText("Taquilla de lanchas")).toBeVisible();
  await expect(page.getByRole("group", { name: "Tipo de embarcación en taquilla" })).toHaveCount(0);
  await expect(page.getByText("Lanchas", { exact: true }).first()).toBeVisible();

  // Cambiar la URL no cambia el área: sigue siendo la taquilla de lanchas.
  await page.goto("/admin/taquilla?tipo=transbordador");
  await expect(page.getByText("Taquilla de lanchas")).toBeVisible();

  await page.goto("/admin/operacion");
  await expect(page.getByRole("region", { name: "Operación de Lanchas" })).toBeVisible();
  await expect(page.getByRole("region", { name: "Operación de Transbordador" })).toHaveCount(0);
});

test("el admin General sigue viendo el selector y ambos paneles", async ({ page }) => {
  await page.goto("/login");
  await loginFromAuthorizedComputer(page, "admin.coa@pasolanchas.test");
  await expect(page).toHaveURL(/\/admin/);

  await page.goto("/admin/taquilla");
  await expect(page.getByRole("group", { name: "Tipo de embarcación en taquilla" })).toBeVisible();

  await page.goto("/admin/operacion");
  await expect(page.getByRole("region", { name: "Operación de Lanchas" })).toBeVisible();
  await expect(page.getByRole("region", { name: "Operación de Transbordador" })).toBeVisible();
});
