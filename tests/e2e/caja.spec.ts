/** Corte de caja y tablero del día (#70, RF-113 y RF-115). */
import { expect, test } from "@playwright/test";

import { loginFromAuthorizedComputer } from "./auth-helpers";

test("el admin recarga en efectivo, ve su corte, cierra el turno y ve el tablero del día", async ({
  page,
}) => {
  test.slow();
  await page.goto("/login");
  await loginFromAuthorizedComputer(page, "admin.val@pasolanchas.test");
  await expect(page).toHaveURL(/\/admin/);

  // Una recarga en efectivo abre (o usa) el turno de caja del admin.
  await page.goto("/admin/recargas");
  await page.getByLabel("Correo o celular del pasajero").fill("pasajero@pasolanchas.test");
  await page.getByRole("button", { name: "Buscar pasajero" }).click();
  await page.locator("#cash-top-up-amount").fill("20");
  await page.getByRole("button", { name: "Registrar recarga" }).click();
  await expect(page.getByRole("status")).toContainText("Recarga");

  // Corte del turno abierto, desde el menú lateral.
  await page
    .getByRole("navigation", { name: "Navegación principal" })
    .getByRole("link", { name: "Caja" })
    .click();
  await expect(page).toHaveURL(/\/admin\/caja/);
  const openCut = page.getByRole("table", { name: "Corte del turno abierto" });
  await expect(openCut).toContainText("Recargas en efectivo");
  await expect(openCut.getByLabel("Total a entregar")).toContainText("$");

  page.on("dialog", (dialog) => dialog.accept());
  await page.getByRole("button", { name: "Cerrar turno de caja" }).click();
  await expect(page.getByRole("status")).toContainText("Efectivo a entregar");
  await expect(page.getByRole("table", { name: "Corte del último turno cerrado" })).toBeVisible();
  await expect(page.getByRole("table", { name: "Corte del turno abierto" })).toHaveCount(0);

  // Tablero del día por muelle.
  const board = page.getByRole("table", { name: "Tablero del día por muelle" });
  await expect(board).toContainText("Coatzacoalcos");
  await expect(board).toContainText("Villa Allende");
});
