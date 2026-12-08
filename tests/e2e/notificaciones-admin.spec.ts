/**
 * Notificaciones de operación al administrador:
 * Villa Allende envía una solicitud entre muelles y el administrador de Coatzacoalcos ve:
 * - la insignia amarilla junto a «Operación» en la barra de menú,
 * - la campana arriba a la derecha en /admin (y su panel con la solicitud),
 * - y el cuadro «Notificaciones» en /admin/taquilla (sin campana duplicada arriba).
 * Al terminar, Villa Allende retira la solicitud para dejar la base limpia.
 */
import { expect, test } from "@playwright/test";

import { loginFromAuthorizedComputer } from "./auth-helpers";

test("el administrador de Coatzacoalcos ve insignia en Operación, campana y cuadro en Taquilla ante solicitud pendiente", async ({
  page,
  browser,
}) => {
  test.slow();
  const suffix = Date.now();
  const requestReason = `Viento fuerte en bocana ${suffix}`;

  // 1. Admin de Villa Allende crea una solicitud de suspensión hacia Coatzacoalcos
  const valContext = await browser.newContext();
  const valPage = await valContext.newPage();
  let createdRequest = false;

  try {
    await valPage.goto("/login");
    await loginFromAuthorizedComputer(valPage, "admin.val@pasolanchas.test");
    await valPage.goto("/admin/operacion");

    const valServiceCard = valPage.getByRole("region", { name: "Servicio del muelle" });
    await expect(valServiceCard).toBeVisible();

    // Si quedara alguna solicitud pendiente previa, retirarla antes de iniciar.
    const existingWithdraw = valServiceCard.getByRole("button", { name: "Retirar solicitud" });
    if (await existingWithdraw.isVisible().catch(() => false)) {
      await existingWithdraw.click();
      await valPage.getByRole("button", { name: "Sí, retirar" }).click();
      await expect(valPage.getByText("Solicitud retirada.")).toBeVisible();
    }

    await valServiceCard.getByRole("button", { name: "Solicitar suspensión" }).click();
    await valServiceCard.getByLabel("Motivo").fill(requestReason);
    await valServiceCard.getByRole("button", { name: "Enviar solicitud" }).click();
    await valPage.getByRole("button", { name: "Sí, enviar solicitud" }).click();
    await expect(valServiceCard.getByText("Esperando respuesta de Coatzacoalcos")).toBeVisible();
    createdRequest = true;

    // 2. Admin de Coatzacoalcos entra a /admin y ve insignia junto a Operación + campana en la barra superior
    await page.goto("/login");
    await loginFromAuthorizedComputer(page, "admin.coa@pasolanchas.test");
    await expect(page).toHaveURL(/\/admin/);

    const operacionLink = page
      .getByRole("navigation", { name: "Navegación principal" })
      .getByRole("link", { name: /Operación,\s*[1-9]\d*\s*solicitud/i })
      .first();
    await expect(operacionLink).toBeVisible({ timeout: 15_000 });

    const bellButton = page.getByRole("button", {
      name: /Notificaciones de operación,\s*[1-9]\d*\s*solicitud/i,
    });
    await expect(bellButton).toBeVisible({ timeout: 15_000 });

    await bellButton.click();
    const popover = page.getByRole("dialog", { name: "Solicitudes de operación por confirmar" });
    await expect(popover).toBeVisible();
    await expect(popover).toContainText("Solicitud de suspensión desde Villa Allende");
    await expect(popover).toContainText(requestReason);
    await expect(popover.getByRole("link", { name: "Ir a Operación" })).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(popover).toBeHidden();

    // 3. En /admin/taquilla, la campana superior se oculta y se muestra el cuadro «Notificaciones»
    await page.goto("/admin/taquilla");
    await expect(page.getByRole("button", { name: /Notificaciones de operación/i })).toHaveCount(0);

    const taquillaNotifBox = page.getByRole("region", { name: "Notificaciones" });
    await expect(taquillaNotifBox).toBeVisible({ timeout: 15_000 });
    await expect(taquillaNotifBox).toContainText("Solicitud de suspensión desde Villa Allende");
    await expect(taquillaNotifBox).toContainText(requestReason);
    await expect(
      taquillaNotifBox.getByRole("link", { name: /Ver todas en Operación/i }),
    ).toBeVisible();
  } finally {
    // 4. Retirar la solicitud para no dejar pendientes en la base de pruebas
    if (createdRequest) {
      await valPage.goto("/admin/operacion").catch(() => {});
      const valServiceCard = valPage.getByRole("region", { name: "Servicio del muelle" });
      const withdrawBtn = valServiceCard.getByRole("button", { name: "Retirar solicitud" });
      if (await withdrawBtn.isVisible().catch(() => false)) {
        await withdrawBtn.click();
        await valPage.getByRole("button", { name: "Sí, retirar" }).click();
        await expect(valPage.getByText("Solicitud retirada."))
          .toBeVisible()
          .catch(() => {});
      }
    }
    await valContext.close();
  }
});
