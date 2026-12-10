/**
 * Cerrar sesión en todos los dispositivos (issue #39, RF-038).
 * Usa una cuenta propia en `E2E_ACCOUNTS.signOutEverywhere` para no chocar con pruebas en paralelo.
 */
import { expect, test } from "@playwright/test";

import { E2E_ACCOUNTS } from "./accounts";
import { login } from "./auth-helpers";

test("el pasajero cierra sesión en todos sus dispositivos y llega a /login con el aviso", async ({
  page,
}) => {
  const { email, password } = E2E_ACCOUNTS.signOutEverywhere;

  await page.goto("/login");
  await login(page, email, password);
  await expect(page).toHaveURL(/\/pasajero$/);

  await page.goto("/pasajero/cuenta");
  await expect(page.getByRole("heading", { name: "Seguridad" })).toBeVisible();

  await page.getByRole("button", { name: "Cerrar sesión en todos mis dispositivos" }).click();
  await expect(
    page.getByRole("heading", { name: "¿Cerrar sesión en todos tus dispositivos?" }),
  ).toBeVisible();

  await page.getByRole("button", { name: "Cerrar sesión en todos", exact: true }).click();
  await expect(page).toHaveURL(/\/login\?sesion=cerrada-todos$/);
  await expect(page.getByText("Cerraste sesión en todos tus dispositivos.")).toBeVisible();

  // La sesión quedó cerrada en el servidor: volver a /pasajero redirige a /login.
  await page.goto("/pasajero");
  await expect(page).toHaveURL(/\/login/);
});
