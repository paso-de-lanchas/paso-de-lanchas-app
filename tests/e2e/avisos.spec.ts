/** Avisos a pasajeros y permisos por muelle (#73, RF-103 a RF-105). */
import { expect, test } from "@playwright/test";

import { loginFromAuthorizedComputer } from "./auth-helpers";

test("el admin navega desde el menú lateral, publica para su muelle y otro muelle no puede cerrarlo", async ({
  browser,
  page,
}) => {
  test.slow();
  const uniqueTitle = `Aviso norte Coa ${Date.now()}`;

  // 1. Iniciar sesión como administrador de Coatzacoalcos y abrir "Avisos" desde SidebarNav
  await page.goto("/login");
  await loginFromAuthorizedComputer(page, "admin.coa@pasolanchas.test");
  await expect(page).toHaveURL(/\/admin/);

  const nav = page.getByRole("navigation", { name: "Navegación principal" });
  await nav.getByRole("link", { name: "Avisos" }).click();
  await expect(page).toHaveURL(/\/admin\/avisos/);
  await expect(page.getByRole("heading", { name: "Avisos a pasajeros" })).toBeVisible();

  // 2. Verificar que solo puede elegir "Todos los muelles" o su muelle (Coatzacoalcos)
  const scopeSelect = page.getByLabel("Alcance");
  // Con varias pruebas en paralelo el formulario tarda: se espera a que tenga sus opciones.
  await expect(scopeSelect.locator("option", { hasText: "Todos los muelles" })).toHaveCount(1);
  const optionsText = await scopeSelect.locator("option").allTextContents();
  expect(optionsText).toContain("Todos los muelles");
  expect(optionsText.some((text) => text.includes("Coatzacoalcos"))).toBe(true);
  expect(optionsText.some((text) => text.includes("Villa Allende"))).toBe(false);

  // 3. Publicar un aviso para Coatzacoalcos
  const coaOptionValue = await scopeSelect
    .locator("option", { hasText: "Coatzacoalcos" })
    .getAttribute("value");
  await scopeSelect.selectOption(coaOptionValue!);
  await page.getByLabel(/Título del aviso/i).fill(uniqueTitle);
  await page
    .getByLabel(/Mensaje para los pasajeros/i)
    .fill("Abordaje con precaución por viento del norte.");
  await page.getByRole("button", { name: "Publicar aviso" }).click();

  await expect(page.getByRole("status")).toContainText("Aviso publicado correctamente.");
  const createdItem = page.locator("li", { hasText: uniqueTitle });
  await expect(createdItem).toBeVisible();
  await expect(createdItem.getByRole("button", { name: "Finalizar ahora" })).toBeVisible();

  // 4. Entrar en otro contexto como administrador de Villa Allende y comprobar que NO puede cerrarlo
  const valContext = await browser.newContext();
  const valPage = await valContext.newPage();
  await valPage.goto("/login");
  await loginFromAuthorizedComputer(valPage, "admin.val@pasolanchas.test");
  await expect(valPage).toHaveURL(/\/admin/);

  const valNav = valPage.getByRole("navigation", { name: "Navegación principal" });
  await valNav.getByRole("link", { name: "Avisos" }).click();
  await expect(valPage).toHaveURL(/\/admin\/avisos/);

  const foreignItem = valPage.locator("li", { hasText: uniqueTitle });
  await expect(foreignItem).toBeVisible();
  await expect(foreignItem.getByRole("button", { name: "Finalizar ahora" })).toHaveCount(0);
  await valContext.close();

  // 5. Finalizar el aviso como admin de Coatzacoalcos para dejar limpia la lista
  await createdItem.getByRole("button", { name: "Finalizar ahora" }).click();
  await expect(createdItem).toContainText("Finalizado");
});
