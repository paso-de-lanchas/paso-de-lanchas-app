import { expect, test } from "@playwright/test";

import { loginFromAuthorizedComputer } from "./auth-helpers";

/**
 * Flujo de «Reabrir abordaje» y acceso directo «Cancelar» desde «Viajes del muelle».
 * Usa el muelle Villa Allende (admin.val) y la embarcación dedicada E2E-02 creada en globalSetup
 * para no cruzarse con departures-queue.spec.ts (que opera en Coatzacoalcos con E2E-01).
 */
test("cierra abordaje, reabre desde Viajes del muelle y abre Cancelar con motivo visible", async ({
  page,
}) => {
  test.slow();
  await page.goto("/login");
  await loginFromAuthorizedComputer(page, "admin.val@pasolanchas.test");
  await expect(page).toHaveURL(/\/admin/);
  await page.goto("/admin/operacion");

  // 1. Formar E2E-02 en Villa Allende (pasa directo a BOARDING si no hay otra lancha abordando).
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

  await vesselSelect.selectOption({ label: "E2E-02 — Lancha Reabrir E2E (Lancha · 25 pax)" });
  await destSelect.selectOption(destId!);
  await addButton.click();
  await expect(
    page.getByRole("status").filter({ hasText: "Embarcación agregada a la operación." }),
  ).toBeVisible();
  await page.reload();

  // 2. Si en la base de desarrollo quedó otra lancha abordando en Villa Allende, se cierra su abordaje
  //    hasta que le toque a E2E-02; después se cierra el de E2E-02.
  const boatPanel = page.getByRole("region", { name: "Operación de Lanchas" });
  const closeBoardingButton = boatPanel.getByRole("button", { name: /cerrar abordaje/i });
  const e2eBoarding = boatPanel.getByText("E2E-02 — Lancha Reabrir E2E");
  for (let attempt = 0; attempt < 5; attempt += 1) {
    await expect(closeBoardingButton).toBeVisible();
    if (await e2eBoarding.isVisible()) break;
    await closeBoardingButton.click();
    await expect(page.getByRole("status").filter({ hasText: /abordaje cerrado/i })).toBeVisible();
    // Recarga para leer el estado ya asentado (evita hacer clic mientras la vista se refresca).
    await page.reload();
  }
  await expect(e2eBoarding).toBeVisible();
  await closeBoardingButton.click();

  // 3. En «Viajes del muelle», la tarjeta de E2E-02 muestra «Abordaje cerrado» y «Reabrir abordaje».
  const dockTripsSection = page.getByRole("region", { name: "Viajes del muelle" });
  const tripCard = dockTripsSection.locator("article", { hasText: "(E2E-02)" });
  await expect(tripCard).toBeVisible();
  await expect(tripCard.getByText("Abordaje cerrado")).toBeVisible();

  const reopenButton = tripCard.getByRole("button", { name: "Reabrir abordaje" });
  await expect(reopenButton).toBeVisible();
  await reopenButton.click();

  // 4. Al reabrir sin confirmación, la salida vuelve a «Abordando» y desaparece «Reabrir abordaje».
  await expect(tripCard.getByText("Abordando")).toBeVisible();
  await expect(reopenButton).toHaveCount(0);

  // 5. El enlace «Cancelar» lleva al detalle con ?cancelar=1 y el campo de motivo visible.
  const cancelLink = tripCard.getByRole("link", { name: "Cancelar" });
  await expect(cancelLink).toBeVisible();
  await cancelLink.click();

  await expect(page).toHaveURL(/\/admin\/operacion\/[0-9a-f-]+\?cancelar=1$/i);
  const reasonInput = page.getByRole("textbox", { name: /motivo obligatorio de cancelación/i });
  await expect(reasonInput).toBeVisible();
  await expect(reasonInput).toBeFocused();
});
