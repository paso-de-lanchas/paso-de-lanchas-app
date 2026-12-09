/**
 * QR con varios boletos (hasta 5) en taquilla (Tarea 22):
 * el admin escanea el QR del pasajero, sube el contador a 3 boletos, revisa el total,
 * confirma el cobro y ve la confirmación con los 3 lugares asignados.
 */
import { execSync } from "node:child_process";

import { expect, test } from "@playwright/test";

import { loginFromAuthorizedComputer } from "./auth-helpers";

test.describe.configure({ mode: "serial" });

function boardingScript(args = ""): string {
  const output = execSync(`npx tsx scripts/dev-e2e-boarding.ts ${args}`, { encoding: "utf8" });
  return (JSON.parse(output.trim().split("\n").at(-1)!) as { qr: string }).qr;
}

test("el admin escanea un QR, cobra 3 boletos y ve los 3 lugares asignados", async ({ page }) => {
  test.slow();
  boardingScript(); // lancha de pruebas en Villa Allende (capacidad 5) + pasajero con $100

  await page.goto("/login");
  await loginFromAuthorizedComputer(page, "admin.val@pasolanchas.test");
  await expect(page).toHaveURL(/\/admin/);
  await page.goto("/admin/taquilla");

  await expect(page.getByLabel("Lugares ocupados")).toHaveText("0/5");

  const qrField = page.getByRole("textbox", { name: /código qr/i });
  const qr = boardingScript("--qr-only");
  await qrField.fill(qr);
  await qrField.press("Enter");

  const preview = page.getByRole("form", { name: "Vista previa del abordaje" });
  await expect(preview).toBeVisible();
  await expect(preview).toContainText("Pasajera de abordaje");

  const addButton = preview.getByRole("button", { name: "Agregar un boleto" });
  await addButton.click();
  await addButton.click();

  await expect(preview.getByLabel("Cantidad de boletos")).toHaveText("3");
  await expect(preview).toContainText("$30.00");

  await preview.getByRole("button", { name: "Cobrar 3 boletos" }).click();

  const confirmation = page.getByRole("status", { name: "Abordaje registrado" });
  await expect(confirmation).toContainText("Pasajera de abordaje");
  await expect(confirmation).toContainText("3 boletos");
  await expect(confirmation).toContainText("1, 2 y 3");
  await expect(page.getByLabel("Lugares ocupados")).toHaveText("3/5");
});

test("cuando no caben todos los boletos en Lancha, aparta el excedente en la siguiente confirmada", async ({
  page,
}) => {
  test.slow();
  boardingScript("--overflow"); // 2 libres en E2E-L1 + 5 libres en E2E-L2 confirmada en fila

  await page.goto("/login");
  await loginFromAuthorizedComputer(page, "admin.val@pasolanchas.test");
  await expect(page).toHaveURL(/\/admin/);
  await page.goto("/admin/taquilla");

  await expect(page.getByLabel("Lugares ocupados")).toHaveText("3/5");

  const qrField = page.getByRole("textbox", { name: /código qr/i });
  const qr = boardingScript("--qr-only");
  await qrField.fill(qr);
  await qrField.press("Enter");

  const preview = page.getByRole("form", { name: "Vista previa del abordaje" });
  await expect(preview).toBeVisible();

  const addButton = preview.getByRole("button", { name: "Agregar un boleto" });
  await addButton.click();
  await addButton.click();

  await expect(preview.getByLabel("Cantidad de boletos")).toHaveText("3");
  await expect(preview).toContainText(
    "Caben 2 en Lancha de pruebas. 1 boleto se aparta en Lancha siguiente E2E (E2E-L2), que está en fila.",
  );
  await expect(preview).toContainText("$30.00");

  await preview.getByRole("button", { name: "Cobrar 3 boletos" }).click();

  const confirmation = page.getByRole("status", { name: "Abordaje registrado" });
  await expect(confirmation).toContainText("Pasajera de abordaje");
  await expect(confirmation).toContainText("Apartado · E2E-L2 · lugar 1");
});
