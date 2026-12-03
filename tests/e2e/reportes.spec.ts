/** Reportes de operación e ingresos (#75, RF-110 a RF-115). */
import { expect, test } from "@playwright/test";

import { loginFromAuthorizedComputer } from "./auth-helpers";

test("el admin abre Reportes, ve los KPIs, cambia de periodo y puede exportar CSV", async ({
  page,
}) => {
  test.slow();
  await page.goto("/login");
  await loginFromAuthorizedComputer(page, "admin.coa@pasolanchas.test");
  await expect(page).toHaveURL(/\/admin$/);

  await page
    .getByRole("navigation", { name: "Navegación principal" })
    .getByRole("link", { name: "Reportes" })
    .click();
  await expect(page).toHaveURL(/\/admin\/reportes/);

  await expect(page.getByRole("heading", { name: "Reportes", exact: true })).toBeVisible();
  const kpis = page.getByRole("region", { name: "Indicadores principales" });
  await expect(kpis).toContainText("Pasajeros transportados");
  await expect(kpis).toContainText("Ingresos por abordajes");
  await expect(kpis).toContainText("Viajes realizados");
  await expect(kpis).toContainText("Ocupación promedio");

  // Cambia el periodo a "Hoy"
  await page.getByRole("button", { name: "Hoy", exact: true }).click();
  await expect(page).toHaveURL(/preset=today/);

  // Exportación CSV protegida responde 200 text/csv
  const csvResponse = await page.request.get("/api/admin/reportes/export.csv?preset=7d");
  expect(csvResponse.status()).toBe(200);
  expect(csvResponse.headers()["content-type"]).toContain("text/csv");
  const csvText = await csvResponse.text();
  expect(csvText).toContain("Pasajeros transportados");
});
