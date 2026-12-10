/** Descuentos compartido (ADMIN y SUPERADMIN) con búsqueda por pasajero y separación de navegación. */
import { expect, test } from "@playwright/test";

import { loginFromAuthorizedComputer } from "./auth-helpers";

test("el admin busca una solicitud de descuento por nombre y ya no ve Tarifas ni Avisos en su menú", async ({
  page,
}) => {
  test.slow();

  await page.goto("/login");
  await loginFromAuthorizedComputer(page, "admin.coa@pasolanchas.test");
  await expect(page).toHaveURL(/\/admin/);

  // 1. Verificar navegación final del administrador: conserva Descuentos y Mapa, sin Tarifas ni Avisos
  const nav = page.getByRole("navigation", { name: "Navegación principal" });
  await expect(nav.getByRole("link", { name: "Descuentos" })).toBeVisible();
  await expect(nav.getByRole("link", { name: "Mapa en vivo" })).toBeVisible();
  await expect(nav.getByRole("link", { name: "Tarifas" })).toHaveCount(0);
  await expect(nav.getByRole("link", { name: /Avisos/i })).toHaveCount(0);

  // 2. Abrir Descuentos y buscar al pasajero de prueba por nombre (?q=)
  await nav.getByRole("link", { name: "Descuentos" }).click();
  await expect(page).toHaveURL(/\/admin\/descuentos/);
  await expect(page.getByRole("heading", { name: "Descuentos Estudiante e INAPAM" })).toBeVisible();

  const searchInput = page.getByRole("searchbox", { name: "Buscar pasajero" });
  await searchInput.fill("Valeria Estudiante");
  await page.getByRole("button", { name: "Buscar" }).click();

  await expect(page).toHaveURL(/\/admin\/descuentos\?q=Valeria(\+|%20)Estudiante/);
  await expect(page.getByRole("heading", { name: /Valeria Estudiante E2E/i })).toBeVisible();

  // 3. Buscar un nombre inexistente muestra mensaje vacío claro y permite limpiar
  await searchInput.fill("ZzzNoExiste");
  await page.getByRole("button", { name: "Buscar" }).click();
  await expect(
    page.getByText("No encontramos solicitudes de «ZzzNoExiste».").filter({ visible: true }),
  ).toBeVisible();

  await page.getByRole("link", { name: "Limpiar" }).click();
  await expect(page).toHaveURL(/\/admin\/descuentos$/);
});

test("el superadmin ve Tarifas, Descuentos y Avisos y horario en su menú y abre /superadmin/descuentos", async ({
  page,
}) => {
  test.slow();

  await page.goto("/login");
  await loginFromAuthorizedComputer(page, "superadmin@pasolanchas.test");
  await expect(page).toHaveURL(/\/superadmin/);

  const nav = page.getByRole("navigation", { name: "Navegación principal" });
  await expect(nav.getByRole("link", { name: "Tarifas" })).toBeVisible();
  await expect(nav.getByRole("link", { name: "Descuentos" })).toBeVisible();
  await expect(nav.getByRole("link", { name: "Avisos y horario" })).toBeVisible();

  await nav.getByRole("link", { name: "Descuentos" }).click();
  await expect(page).toHaveURL(/\/superadmin\/descuentos/);
  await expect(page.getByRole("heading", { name: "Descuentos Estudiante e INAPAM" })).toBeVisible();

  const searchInput = page.getByRole("searchbox", { name: "Buscar pasajero" });
  await searchInput.fill("Valeria Estudiante");
  await page.getByRole("button", { name: "Buscar" }).click();

  await expect(page).toHaveURL(/\/superadmin\/descuentos\?q=Valeria(\+|%20)Estudiante/);
  await expect(page.getByRole("heading", { name: /Valeria Estudiante E2E/i })).toBeVisible();
});
