import { expect, test } from "@playwright/test";

import { loginFromAuthorizedComputer } from "./auth-helpers";

test("forma una embarcacion en el muelle, aborda y cierra abordaje", async ({ page }) => {
  test.slow();
  await page.goto("/login");
  await loginFromAuthorizedComputer(page, "admin.coa@pasolanchas.test");
  await expect(page).toHaveURL(/\/admin/);
  await page.goto("/admin/operacion");

  // El menú lateral también tiene un form (Cerrar sesión): se busca el de "Formar embarcación".
  const enqueueForm = page
    .locator("section", { has: page.getByRole("heading", { name: "Formar embarcación en fila" }) })
    .locator("form");
  const vesselSelect = enqueueForm.locator("select").first();
  const destSelect = enqueueForm.locator("select").nth(1);
  const addButton = page.getByRole("button", { name: /agregar a la fila/i });

  const destOption = destSelect.locator("option").first();
  await expect(destOption).toHaveCount(1);

  const destId = await destOption.getAttribute("value");
  expect(destId).toBeTruthy();

  await vesselSelect.selectOption({ label: "E2E-01 — Lancha E2E (Lancha · 25 pax)" });
  await destSelect.selectOption(destId!);
  await addButton.click();

  const boatPanel = page.getByRole("region", { name: "Operación de Lanchas" });
  const closeBoardingButton = boatPanel.getByRole("button", { name: /cerrar abordaje/i });
  await expect(closeBoardingButton).toBeVisible();
  await closeBoardingButton.click();

  await expect(closeBoardingButton).toHaveCount(0);
});
