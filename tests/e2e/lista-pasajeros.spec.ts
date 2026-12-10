/** Lista de pasajeros de una salida (RF-066) con filtros y exportación CSV protegida. */
import { execSync } from "node:child_process";

import { expect, test } from "@playwright/test";

import { loginFromAuthorizedComputer } from "./auth-helpers";

test("el admin abre la lista de pasajeros de una salida, filtra y exporta CSV", async ({
  page,
}) => {
  test.slow();
  // Prepara salida abordando en Villa Allende con Lancha de pruebas
  execSync("npx tsx scripts/dev-e2e-boarding.ts", { encoding: "utf8" });

  await page.goto("/login");
  await loginFromAuthorizedComputer(page, "admin.val@pasolanchas.test");
  await expect(page).toHaveURL(/\/admin$/);

  // Vende un boleto en efectivo en taquilla para que la lista tenga al menos un registro
  await page.goto("/admin/taquilla");
  await page.getByRole("button", { name: /Revisar compra \(1 boleto\)/i }).click();
  await page.getByRole("button", { name: "Confirmar compra" }).click();
  await expect(page.getByRole("status", { name: "Venta registrada" })).toBeVisible();

  // Abre la lista de pasajeros desde el enlace en Taquilla
  await page.getByRole("link", { name: "Lista de pasajeros" }).click();
  await expect(page).toHaveURL(/\/admin\/operacion\/[0-9a-f-]+$/);
  await expect(page.getByRole("heading", { name: /Pasajeros ·/i })).toBeVisible();

  // Verifica filtros
  await expect(page.getByRole("button", { name: /Todos \(/i })).toBeVisible();
  await page.getByRole("button", { name: /Boleto en efectivo/i }).click();
  await expect(page.getByRole("table")).toContainText("Sin cuenta (boleto)");

  // Exportación CSV protegida responde 200 text/csv
  const departureId = page.url().split("/").at(-1)!;
  const csvResponse = await page.request.get(`/api/admin/salidas/${departureId}/pasajeros.csv`);
  expect(csvResponse.status()).toBe(200);
  expect(csvResponse.headers()["content-type"]).toContain("text/csv");
  const csvText = await csvResponse.text();
  expect(csvText).toContain("Lugar,Pasajero");
});
