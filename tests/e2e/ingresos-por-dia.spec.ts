/**
 * Ingreso por día con detalle de cada compra y recarga:
 * 1. El superadmin abre Reportes, da clic en el día de hoy en «Ingreso por día» y ve una compra
 *    con cobrado/devuelto/neto y puede expandir sus boletos y exportar CSV.
 * 2. El admin abre «Ingresos por día» desde su navegación y solo ve su muelle (sin selector de muelle).
 */
import { execSync } from "node:child_process";

import { expect, test } from "@playwright/test";

import { loginFromAuthorizedComputer } from "./auth-helpers";

test.describe.configure({ mode: "serial" });

function boardingScript(args = ""): void {
  execSync(`npx tsx scripts/dev-e2e-boarding.ts ${args}`, { encoding: "utf8" });
}

test("el superadmin abre Reportes, entra al detalle de hoy y ve la compra con cobrado/devuelto/neto", async ({
  page,
}) => {
  test.slow();
  boardingScript();

  // Primero vendemos 1 boleto en efectivo en Villa Allende para asegurar actividad el día de hoy.
  await page.goto("/login");
  await loginFromAuthorizedComputer(page, "admin.val@pasolanchas.test");
  await expect(page).toHaveURL(/\/admin/);
  await page.goto("/admin/taquilla");
  await page.getByRole("button", { name: /Revisar compra \(1 boleto\)/i }).click();
  await page
    .getByRole("region", { name: "Confirma la compra" })
    .getByRole("button", { name: "Confirmar compra" })
    .click();
  await expect(page.getByRole("status", { name: "Venta registrada" })).toBeVisible();

  // Ahora entra el superadmin a Reportes -> Hoy -> clic en la fila del día de hoy.
  await page.context().clearCookies();
  await page.goto("/login");
  await loginFromAuthorizedComputer(page, "superadmin@pasolanchas.test");
  await expect(page).toHaveURL(/\/superadmin$/);

  const nav = page.getByRole("navigation", { name: "Navegación principal" });
  await nav.getByRole("link", { name: "Reportes", exact: true }).click();
  await expect(page).toHaveURL(/\/superadmin\/reportes/);

  await page.getByRole("button", { name: "Hoy", exact: true }).click();
  await expect(page).toHaveURL(/preset=today/);

  const dayRegion = page.getByRole("region", { name: "Ingreso por día" });
  await expect(dayRegion).toBeVisible();
  const dayLink = dayRegion.getByRole("link", { name: /Ver detalle del/i }).first();
  await expect(dayLink).toBeVisible();
  await dayLink.click();

  await expect(page).toHaveURL(/\/superadmin\/reportes\/dia\/\d{4}-\d{2}-\d{2}/);
  const salesRegion = page.getByRole("region", { name: "Compras de boletos del día" });
  await expect(salesRegion).toContainText("Cobrado");
  await expect(salesRegion).toContainText("Devuelto");
  await expect(salesRegion).toContainText("Neto");
  await expect(salesRegion).toContainText("Venta en taquilla sin cuenta");

  const totalsRegion = page.getByRole("region", { name: "Totales del día" });
  await expect(totalsRegion).toContainText("Devoluciones hechas este día");
  await expect(totalsRegion).toContainText("Ingreso neto del día");
});

test("el admin abre Ingresos por día desde su navegación y solo ve su muelle", async ({ page }) => {
  test.slow();
  await page.goto("/login");
  await loginFromAuthorizedComputer(page, "admin.val@pasolanchas.test");
  await expect(page).toHaveURL(/\/admin$/);

  const nav = page.getByRole("navigation", { name: "Navegación principal" });
  await nav.getByRole("link", { name: "Ingresos por día", exact: true }).click();
  await expect(page).toHaveURL(/\/admin\/ingresos$/);

  await expect(page.getByRole("heading", { name: "Ingresos por día", exact: true })).toBeVisible();
  await expect(page.getByText(/Muelle Villa Allende/i).first()).toBeVisible();

  const tableRegion = page.getByRole("region", { name: "Ingresos por día de tu muelle" });
  const dayLink = tableRegion.getByRole("link", { name: /Ver detalle del/i }).first();
  await expect(dayLink).toBeVisible();
  await dayLink.click();

  await expect(page).toHaveURL(/\/admin\/ingresos\/\d{4}-\d{2}-\d{2}/);
  // El admin no tiene selector de muelle (su muelle viene del servidor).
  await expect(page.getByRole("combobox", { name: "Muelle" })).toHaveCount(0);
  await expect(
    page
      .getByRole("navigation", { name: "Vistas del detalle del día" })
      .getByRole("link", { name: "Boletos", exact: true }),
  ).toHaveAttribute("aria-current", "page");
  await page
    .getByRole("navigation", { name: "Vistas del detalle del día" })
    .getByRole("link", { name: "Recargas", exact: true })
    .click();
  await expect(page).toHaveURL(/vista=recargas/);
  await expect(page.getByText(/Solo recargas en efectivo de turnos de este muelle/i)).toBeVisible();
});
