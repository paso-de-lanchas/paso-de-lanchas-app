/** Gestión de flota: crear embarcación y cambiar su estado con historial (#11 y #12). */
import { expect, test } from "@playwright/test";

import { loginFromAuthorizedComputer } from "./auth-helpers";

test("el admin registra una nueva embarcación y cambia su estado a mantenimiento con historial", async ({
  page,
}) => {
  test.slow();
  const suffix = String(Date.now()).slice(-4);
  const code = `E-${suffix}`;
  const name = `Lancha Prueba ${suffix}`;
  const registration = `VER-E2E-${suffix}`;

  await page.goto("/login");
  await loginFromAuthorizedComputer(page, "admin.coa@pasolanchas.test");
  await expect(page).toHaveURL(/\/admin/);

  // 1. Navegar a Flota desde el menú lateral
  await page
    .getByRole("navigation", { name: "Navegación principal" })
    .getByRole("link", { name: "Flota" })
    .click();
  await expect(page).toHaveURL(/\/admin\/flota/);

  // 2. Ir a registrar nueva embarcación
  await page.getByRole("link", { name: /Registrar embarcación/i }).click();
  await expect(page).toHaveURL(/\/admin\/flota\/nueva/);

  await page.getByLabel(/Código/i).fill(code);
  await page.getByLabel(/Matrícula/i).fill(registration);
  await page.getByLabel(/Nombre de la embarcación/i).fill(name);
  await page.getByLabel(/Capacidad de pasajeros/i).fill("40");
  await page.getByLabel(/Color/i).fill("Azul marino");
  await page.getByRole("button", { name: "Registrar embarcación" }).click();

  // 3. Verificar que aparece en la lista de flota y abrir su detalle
  await expect(page).toHaveURL(/\/admin\/flota$/);
  const row = page.locator("tr", { hasText: code });
  await expect(row).toBeVisible();
  await expect(row).toContainText(name);
  await row.getByRole("link", { name: "Gestionar" }).click();
  await expect(page).toHaveURL(/\/admin\/flota\/[0-9a-f-]+$/);

  // 4. Cambiar estado a "En mantenimiento" con motivo obligatorio
  await page
    .getByRole("group", { name: "Nuevo estado" })
    .getByRole("button", { name: "En mantenimiento" })
    .click();
  await page.getByLabel(/Motivo del cambio/i).fill("Revisión preventiva E2E");
  await page.getByRole("button", { name: "Guardar estado" }).click();

  await expect(page.getByRole("status")).toContainText("actualizado");
  const history = page.getByRole("region", { name: "Historial de estados" });
  await expect(history).toContainText("Revisión preventiva E2E");
  await expect(history).toContainText("En mantenimiento");
});
