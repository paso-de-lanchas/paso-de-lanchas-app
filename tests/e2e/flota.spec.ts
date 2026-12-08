/** Gestión de flota en Superadministración: crear embarcación y cambiar su estado con historial (#11 y #12). */
import { expect, test } from "@playwright/test";

import { loginFromAuthorizedComputer } from "./auth-helpers";

test("el superadmin registra una nueva embarcación y cambia su estado a mantenimiento con historial", async ({
  page,
}) => {
  test.slow();
  const suffix = String(Date.now()).slice(-4);
  const name = `Lancha Prueba ${suffix}`;
  const registration = `VER-E2E-${suffix}`;

  await page.goto("/login");
  await loginFromAuthorizedComputer(page, "superadmin@pasolanchas.test");
  await expect(page).toHaveURL(/\/superadmin/);

  // 1. Verificar enlaces en la barra lateral y navegar a Flota
  const nav = page.getByRole("navigation", { name: "Navegación principal" });
  await expect(nav.getByRole("link", { name: "Flota" })).toBeVisible();
  await expect(nav.getByRole("link", { name: "Choferes" })).toBeVisible();
  await expect(nav.getByRole("link", { name: "Reportes" })).toBeVisible();
  await expect(nav.getByRole("link", { name: "Mapa en vivo" })).toBeVisible();
  await nav.getByRole("link", { name: "Flota" }).click();
  await expect(page).toHaveURL(/\/superadmin\/flota/);

  // 2. Ir a registrar nueva embarcación
  await page.getByRole("link", { name: /Registrar embarcación/i }).click();
  await expect(page).toHaveURL(/\/superadmin\/flota\/nueva/);

  const codeSelect = page.getByLabel(/Código/i);
  const selectedCode = await codeSelect.inputValue();
  expect(selectedCode).toMatch(/^L-\d{2}$/);
  await page.getByLabel(/Matrícula/i).fill(registration);
  await page.getByLabel(/Nombre de la embarcación/i).fill(name);
  await page.getByLabel(/Capacidad de pasajeros/i).fill("40");
  await page.getByLabel(/Color/i).selectOption("Azul marino");
  await page.getByRole("button", { name: "Registrar embarcación" }).click();

  // 3. Verificar que aparece en la lista de flota y abrir su detalle
  await expect(page).toHaveURL(/\/superadmin\/flota$/);
  const row = page.locator("tr", { hasText: selectedCode });
  await expect(row).toBeVisible();
  await expect(row).toContainText(name);
  await row.getByRole("link", { name: "Gestionar" }).click();
  await expect(page).toHaveURL(/\/superadmin\/flota\/[0-9a-f-]+$/);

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
