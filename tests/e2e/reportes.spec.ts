/** Reportes de operación e ingresos en Superadministración (#75, RF-110 a RF-115). */
import { expect, test } from "@playwright/test";

import { loginFromAuthorizedComputer } from "./auth-helpers";

test("el superadmin abre Reportes, ve los KPIs, cambia de periodo y puede exportar CSV", async ({
  page,
}) => {
  test.slow();
  await page.goto("/login");
  await loginFromAuthorizedComputer(page, "superadmin@pasolanchas.test");
  await expect(page).toHaveURL(/\/superadmin$/);

  const nav = page.getByRole("navigation", { name: "Navegación principal" });
  await expect(nav.getByRole("link", { name: "Flota" })).toBeVisible();
  await expect(nav.getByRole("link", { name: "Choferes" })).toBeVisible();
  await expect(nav.getByRole("link", { name: "Reportes" })).toBeVisible();

  await nav.getByRole("link", { name: "Reportes" }).click();
  await expect(page).toHaveURL(/\/superadmin\/reportes/);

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
  const csvResponse = await page.request.get("/api/superadmin/reportes/export.csv?preset=7d");
  expect(csvResponse.status()).toBe(200);
  expect(csvResponse.headers()["content-type"]).toContain("text/csv");
  const csvText = await csvResponse.text();
  expect(csvText).toContain("Pasajeros transportados");
});

test("el admin ya no ve Flota, Choferes ni Reportes en su navegación", async ({ page }) => {
  test.slow();
  await page.goto("/login");
  await loginFromAuthorizedComputer(page, "admin.coa@pasolanchas.test");
  await expect(page).toHaveURL(/\/admin$/);

  const nav = page.getByRole("navigation", { name: "Navegación principal" });
  await expect(nav.getByRole("link", { name: "Mapa en vivo" })).toBeVisible();
  await expect(nav.getByRole("link", { name: "Flota" })).toHaveCount(0);
  await expect(nav.getByRole("link", { name: "Choferes" })).toHaveCount(0);
  await expect(nav.getByRole("link", { name: "Reportes" })).toHaveCount(0);
});
