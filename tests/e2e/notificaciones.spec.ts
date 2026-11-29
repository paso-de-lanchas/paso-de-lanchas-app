/** Notificaciones al pasajero: recarga acreditada (RF-106), lectura y preferencias (RF-109). */
import { expect, test } from "@playwright/test";

import { login, loginFromAuthorizedComputer } from "./auth-helpers";

test("el pasajero recibe notificación al acreditarse una recarga, la marca como leída y gestiona preferencias", async ({
  browser,
  page,
}) => {
  test.slow();

  // 1. El administrador acredita una recarga en efectivo al pasajero de prueba (RF-106)
  const adminContext = await browser.newContext();
  const adminPage = await adminContext.newPage();
  await adminPage.goto("/login");
  await loginFromAuthorizedComputer(adminPage, "admin.coa@pasolanchas.test");
  await expect(adminPage).toHaveURL(/\/admin/);

  await adminPage.goto("/admin/recargas");
  await adminPage.getByLabel("Correo o celular del pasajero").fill("pasajero@pasolanchas.test");
  await adminPage.getByRole("button", { name: "Buscar pasajero" }).click();
  await expect(adminPage.getByRole("heading", { name: "Pasajera de prueba" })).toBeVisible();

  await adminPage.locator("#cash-top-up-amount").fill("50");
  await adminPage.getByRole("button", { name: "Registrar recarga" }).click();
  await expect(adminPage.getByRole("status")).toContainText("Recarga");
  await adminContext.close();

  // 2. El pasajero entra a /pasajero, ve el contador de no leídas y marca la notificación como leída
  await page.goto("/login");
  await login(page, "pasajero@pasolanchas.test");
  await expect(page).toHaveURL(/\/pasajero/);

  const notifSection = page.locator("section", {
    has: page.getByRole("heading", { name: "Notificaciones", exact: true }),
  });
  await expect(notifSection).toBeVisible();
  await expect(notifSection.getByLabel("Contador de notificaciones sin leer")).toContainText(
    "1 sin leer",
  );

  const rechargeItem = notifSection.locator("li", { hasText: "$50.00 MXN" }).first();
  await expect(rechargeItem).toBeVisible();
  await rechargeItem.getByRole("button", { name: "Marcar como leída" }).click();

  await expect(notifSection.getByLabel("Contador de notificaciones sin leer")).toContainText(
    "0 sin leer",
  );

  // 3. El pasajero abre Mi cuenta y desactiva/reactiva las notificaciones (RF-109)
  await page.getByRole("link", { name: /Mi cuenta/i }).click();
  await expect(page).toHaveURL(/\/pasajero\/cuenta/);

  const toggle = page.getByRole("switch", { name: "Activar o desactivar notificaciones" });
  await expect(toggle).toHaveAttribute("aria-checked", "true");

  await toggle.click();
  await expect(toggle).toHaveAttribute("aria-checked", "false");
  await expect(page.getByRole("status")).toContainText("Notificaciones desactivadas");

  // Reactivar para dejar la cuenta semilla en su estado original
  await toggle.click();
  await expect(toggle).toHaveAttribute("aria-checked", "true");
});
