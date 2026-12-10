/** Avisos a pasajeros y horario semanal por muelle en Superadministración (#73, RF-103 a RF-105). */
import { expect, test } from "@playwright/test";

import { loginFromAuthorizedComputer } from "./auth-helpers";

test("el superadmin elige muelle para horario, publica un aviso para un muelle y lo finaliza", async ({
  page,
}) => {
  test.slow();
  const uniqueTitle = `Aviso norte Val ${Date.now()}`;

  // 1. Iniciar sesión como superadministrador y abrir "Avisos y horario" desde la navegación lateral
  await page.goto("/login");
  await loginFromAuthorizedComputer(page, "superadmin@pasolanchas.test");
  await expect(page).toHaveURL(/\/superadmin/);

  const nav = page.getByRole("navigation", { name: "Navegación principal" });
  await nav.getByRole("link", { name: "Avisos y horario" }).click();
  await expect(page).toHaveURL(/\/superadmin\/avisos/);
  await expect(page.getByRole("heading", { name: "Avisos y horario" })).toBeVisible();

  // 2. Cambiar el muelle del panel de horario a Villa Allende y guardar el horario
  const dockNav = page.getByRole("navigation", { name: "Muelle para horario y operación" });
  await expect(dockNav.getByRole("link", { name: "Coatzacoalcos" })).toBeVisible();
  await expect(dockNav.getByRole("link", { name: "Villa Allende" })).toBeVisible();
  await dockNav.getByRole("link", { name: "Villa Allende" }).click();
  await expect(page).toHaveURL(/\/superadmin\/avisos\?muelle=/);

  const scheduleSection = page.getByRole("region", { name: "Horario semanal de servicio" });
  await scheduleSection.getByRole("button", { name: "Guardar horario" }).click();
  await expect(scheduleSection.getByRole("status")).toContainText(
    "Horario semanal de Muelle Villa Allende guardado correctamente.",
  );

  // 3. Verificar que el selector de destino incluye General y ambos muelles
  const scopeSelect = page.getByLabel("Destino");
  await expect(scopeSelect.locator("option", { hasText: /General/i })).toHaveCount(1);
  const optionsText = await scopeSelect.locator("option").allTextContents();
  expect(optionsText.some((text) => text.includes("General"))).toBe(true);
  expect(optionsText.some((text) => text.includes("Coatzacoalcos"))).toBe(true);
  expect(optionsText.some((text) => text.includes("Villa Allende"))).toBe(true);

  // 4. Publicar un aviso para Villa Allende
  const valOptionValue = await scopeSelect
    .locator("option", { hasText: "Villa Allende" })
    .getAttribute("value");
  await scopeSelect.selectOption(valOptionValue!);
  await page.getByLabel(/Título del aviso/i).fill(uniqueTitle);
  await page
    .getByLabel(/Mensaje para los pasajeros/i)
    .fill("Abordaje con precaución por viento del norte en Villa Allende.");
  await page.getByRole("button", { name: "Publicar aviso" }).click();

  await expect(page.getByText("Aviso publicado correctamente.")).toBeVisible();
  const createdItem = page.locator("li", { hasText: uniqueTitle });
  await expect(createdItem).toBeVisible();
  await expect(createdItem).toContainText("Muelle Villa Allende");
  await expect(createdItem.getByRole("button", { name: "Finalizar ahora" })).toBeVisible();

  // 5. Finalizar el aviso para dejar limpia la lista
  await createdItem.getByRole("button", { name: "Finalizar ahora" }).click();
  await expect(createdItem).toContainText("Finalizado");
});
