/**
 * Solicitudes de servicio entre muelles (ADR 0006):
 * Admin de Coatzacoalcos solicita suspender el servicio, admin de Villa Allende lo ve en
 * /admin/operacion y lo rechaza con motivo, y Coatzacoalcos ve el motivo del rechazo.
 * (Se usa la suspensión porque la preparación E2E deja un servicio extraordinario activo, y al
 * rechazarla nada cambia para las demás pruebas.)
 */
import { expect, test } from "@playwright/test";

import { loginFromAuthorizedComputer } from "./auth-helpers";

test("solicitud de suspensión entre muelles rechazada con motivo", async ({ page, browser }) => {
  test.slow();
  const suffix = Date.now();
  const requestReason = `Norte fuerte en la bocana ${suffix}`;
  const rejectReason = `Sin tripulación disponible hoy ${suffix}`;

  // 1. Admin de Coatzacoalcos entra y abre /admin/operacion
  await page.goto("/login");
  await loginFromAuthorizedComputer(page, "admin.coa@pasolanchas.test");
  await page.goto("/admin/operacion");

  const serviceCard = page.getByRole("region", { name: "Servicio del muelle" });
  await expect(serviceCard).toBeVisible();

  // Si hubiera una solicitud pendiente previa, retirarla antes de iniciar.
  const withdrawButton = serviceCard.getByRole("button", { name: "Retirar solicitud" });
  if (await withdrawButton.isVisible().catch(() => false)) {
    await withdrawButton.click();
    await page.getByRole("button", { name: "Sí, retirar" }).click();
    await expect(page.getByText("Solicitud retirada.")).toBeVisible();
  }

  // 2. Coatzacoalcos solicita suspender el servicio con motivo
  await serviceCard.getByRole("button", { name: "Solicitar suspensión" }).click();
  await serviceCard.getByLabel("Motivo").fill(requestReason);
  await serviceCard.getByRole("button", { name: "Enviar solicitud" }).click();
  await page.getByRole("button", { name: "Sí, enviar solicitud" }).click();

  await expect(serviceCard.getByText("Esperando respuesta de Villa Allende")).toBeVisible();

  // 3. Admin de Villa Allende entra en otro contexto, ve la solicitud y la rechaza con motivo
  const valContext = await browser.newContext();
  const valPage = await valContext.newPage();
  try {
    await valPage.goto("/login");
    await loginFromAuthorizedComputer(valPage, "admin.val@pasolanchas.test");
    await valPage.goto("/admin/operacion");

    const receivedSection = valPage.getByRole("region", { name: "Solicitudes recibidas" });
    await expect(receivedSection).toBeVisible();
    await expect(receivedSection).toContainText(requestReason);

    await receivedSection.getByRole("button", { name: "Rechazar" }).click();
    await receivedSection.getByLabel("Motivo del rechazo (obligatorio)").fill(rejectReason);
    await receivedSection.getByRole("button", { name: "Confirmar rechazo" }).click();
    await valPage.getByRole("button", { name: "Sí, rechazar" }).click();

    await expect(valPage.getByText("Solicitud rechazada; se avisó al otro muelle.")).toBeVisible();
  } finally {
    await valContext.close();
  }

  // 4. Coatzacoalcos recarga y ve el motivo del rechazo; lo descarta para dejar limpio
  await page.reload();
  const reloadedServiceCard = page.getByRole("region", { name: "Servicio del muelle" });
  await expect(reloadedServiceCard).toContainText(rejectReason);
  await reloadedServiceCard.getByRole("button", { name: "Entendido" }).click();
  await expect(reloadedServiceCard).not.toContainText(rejectReason);
});
