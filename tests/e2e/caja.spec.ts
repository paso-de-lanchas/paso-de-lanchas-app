/** Corte de caja con arqueo ciego y tablero del día (#70, RF-113 y RF-115). */
import { expect, test } from "@playwright/test";

import { loginFromAuthorizedComputer } from "./auth-helpers";

test("arqueo ciego: exige nota cuando hay diferencia, cierra directo cuando cuadra y muestra tablero del día", async ({
  page,
}) => {
  test.slow();
  await page.goto("/login");
  await loginFromAuthorizedComputer(page, "admin.val@pasolanchas.test");
  await expect(page).toHaveURL(/\/admin/);

  page.on("dialog", (dialog) => dialog.accept());

  // 1. Primera recarga en efectivo para asegurar turno abierto y probar diferencia en arqueo ciego.
  await page.goto("/admin/recargas");
  await page.getByLabel("Correo o celular del pasajero").fill("pasajero@pasolanchas.test");
  await page.getByRole("button", { name: "Buscar pasajero" }).click();
  await page.locator("#cash-top-up-amount").fill("20");
  await page.getByRole("button", { name: "Registrar recarga" }).click();
  await expect(page.getByRole("status")).toContainText("Recarga");

  // Abrir Corte de caja desde el menú lateral.
  await page
    .getByRole("navigation", { name: "Navegación principal" })
    .getByRole("link", { name: "Corte de caja" })
    .click();
  await expect(page).toHaveURL(/\/admin\/caja/);

  const openOps = page.getByRole("table", { name: "Operaciones del turno abierto" });
  await expect(openOps).toContainText("Recargas en efectivo");

  // El campo de efectivo contado empieza vacío y no muestra el esperado antes de declarar conteo.
  const countedField = page.getByLabel("Efectivo contado en caja (MXN)");
  await expect(countedField).toHaveValue("");

  // Declarar un monto que no cuadra (p. ej. $1.00): debe exigir explicación y revelar esperado.
  await countedField.fill("1.00");
  await page.getByRole("button", { name: "Cerrar turno de caja" }).click();
  const noteField = page.getByLabel("Explica la diferencia (obligatorio)");
  await expect(noteField).toBeVisible();
  // Solo tras declarar un conteo que no cuadra aparece la etiqueta exacta "Esperado".
  await expect(page.getByText("Esperado", { exact: true })).toBeVisible();
  await noteField.fill("Diferencia registrada en prueba de arqueo ciego");
  await page.getByRole("button", { name: "Cerrar turno de caja" }).click();

  await expect(page.getByRole("status")).toContainText("Efectivo a entregar");
  await expect(page.getByRole("table", { name: "Corte del último turno cerrado" })).toBeVisible();
  await expect(page.getByRole("table", { name: "Operaciones del turno abierto" })).toHaveCount(0);

  // 2. Nuevo turno limpio con recarga exacta de $20.00: al declarar $20.00 debe cerrar directo.
  await page.goto("/admin/recargas");
  await page.getByLabel("Correo o celular del pasajero").fill("pasajero@pasolanchas.test");
  await page.getByRole("button", { name: "Buscar pasajero" }).click();
  await page.locator("#cash-top-up-amount").fill("20");
  await page.getByRole("button", { name: "Registrar recarga" }).click();
  await expect(page.getByRole("status")).toContainText("Recarga");

  await page.goto("/admin/caja");
  await expect(page.getByRole("table", { name: "Operaciones del turno abierto" })).toBeVisible();
  const countedExact = page.getByLabel("Efectivo contado en caja (MXN)");
  await expect(countedExact).toHaveValue("");
  await countedExact.fill("20.00");
  await page.getByRole("button", { name: "Cerrar turno de caja" }).click();

  await expect(page.getByRole("status")).toContainText("Efectivo a entregar");
  await expect(page.getByRole("table", { name: "Corte del último turno cerrado" })).toBeVisible();
  await expect(page.getByRole("table", { name: "Operaciones del turno abierto" })).toHaveCount(0);

  // 3. Tablero del día por muelle.
  const board = page.getByRole("table", { name: "Tablero del día por muelle" });
  await expect(board).toContainText("Coatzacoalcos");
  await expect(board).toContainText("Villa Allende");
});
