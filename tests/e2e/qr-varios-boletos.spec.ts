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

test("en Lancha permite volver a pasar el QR en la misma salida mostrando los boletos previos y tope de 5", async ({
  page,
}) => {
  test.slow();
  boardingScript(); // lancha de pruebas en Villa Allende (capacidad 5) + pasajero con $100

  await page.goto("/login");
  await loginFromAuthorizedComputer(page, "admin.val@pasolanchas.test");
  await expect(page).toHaveURL(/\/admin/);
  await page.goto("/admin/taquilla");

  await expect(page.getByLabel("Lugares ocupados")).toHaveText("0/5");

  const qrField = page.getByRole("textbox", { name: /código qr/i });
  const qr1 = boardingScript("--qr-only");
  await qrField.fill(qr1);
  await qrField.press("Enter");

  const preview1 = page.getByRole("form", { name: "Vista previa del abordaje" });
  await expect(preview1).toBeVisible();
  await preview1.getByRole("button", { name: "Agregar un boleto" }).click();
  await preview1.getByRole("button", { name: "Cobrar 2 boletos" }).click();

  await expect(page.getByLabel("Lugares ocupados")).toHaveText("2/5");

  // Segundo escaneo en la misma lancha (ventana TOTP +1 para evitar código repetido):
  const qr2 = boardingScript("--qr-only --step-offset=1");
  await qrField.fill(qr2);
  await qrField.press("Enter");

  const preview2 = page.getByRole("form", { name: "Vista previa del abordaje" });
  await expect(preview2).toBeVisible();
  await expect(preview2).toContainText(
    "Ya tiene 2 boletos en esta lancha (lugares 1 y 2). Puede comprar hasta 3 más.",
  );

  await preview2.getByRole("button", { name: "Agregar un boleto" }).click();
  await preview2.getByRole("button", { name: "Cobrar 2 boletos" }).click();

  const confirmation2 = page.getByRole("status", { name: "Abordaje registrado" });
  await expect(confirmation2).toContainText("2 boletos");
  await expect(confirmation2).toContainText("3 y 4");
  await expect(page.getByLabel("Lugares ocupados")).toHaveText("4/5");
});

// Transbordador: volver a pasar el QR con otro vehículo en la misma salida (ADR 0016).
test("en Transbordador permite volver a pasar el QR con otro vehículo y rechaza repetir el mismo", async ({
  page,
}) => {
  test.slow();
  boardingScript("--ferry"); // E2E-T1 en Villa Allende + pasajero con $300 + auto y moto

  await page.goto("/login");
  await loginFromAuthorizedComputer(page, "admin.val@pasolanchas.test");
  await expect(page).toHaveURL(/\/admin/);
  await page.goto("/admin/taquilla?tipo=transbordador");

  await expect(page.getByLabel("Lugares ocupados")).toHaveText("0/40");

  const qrField = page.getByRole("textbox", { name: /código qr/i });

  // 1) Primer escaneo: auto E2E-AUTO1.
  const qrAuto = boardingScript("--qr-only --vehicle=auto");
  await qrField.fill(qrAuto);
  await qrField.press("Enter");

  const preview1 = page.getByRole("form", { name: "Vista previa del abordaje" });
  await expect(preview1).toBeVisible();
  await expect(preview1).toContainText("E2E-AUTO1");
  await preview1.getByRole("button", { name: "Cobrar 1 boleto" }).click();

  const confirmation1 = page.getByRole("status", { name: "Abordaje registrado" });
  await expect(confirmation1).toContainText("Lugar 1");
  await expect(page.getByLabel("Lugares ocupados")).toHaveText("1/40");

  // 2) Segundo escaneo en la misma salida: moto E2E-MOTO1 (vehículo extra).
  const qrMoto = boardingScript("--qr-only --unused-step --vehicle=moto");
  await qrField.fill(qrMoto);
  await qrField.press("Enter");

  const preview2 = page.getByRole("form", { name: "Vista previa del abordaje" });
  await expect(preview2).toBeVisible();
  await expect(preview2).toContainText(
    "Ya tiene 1 boleto en este transbordador (lugar 1). Puede comprar hasta 4 más.",
  );
  await expect(preview2).toContainText("Vehículo extra");
  await expect(preview2).toContainText("E2E-MOTO1");
  await expect(preview2).toContainText("Incluye el lugar del conductor y 1 espacio de");

  await preview2.getByRole("button", { name: "Cobrar 1 boleto" }).click();

  const confirmation2 = page.getByRole("status", { name: "Abordaje registrado" });
  await expect(confirmation2).toContainText("Lugar 2");
  await expect(confirmation2).toContainText("Vehículo · E2E-MOTO1");
  await expect(page.getByLabel("Lugares ocupados")).toHaveText("2/40");

  // 3) Tercer escaneo con el mismo auto → rechazado sin cobrar.
  const qrAutoAgain = boardingScript("--qr-only --unused-step --vehicle=auto");
  await qrField.fill(qrAutoAgain);
  await qrField.press("Enter");

  const alert = page.getByRole("alert", { name: "Escaneo rechazado" });
  await expect(alert).toBeVisible();
  await expect(alert).toContainText("Ese vehículo ya va en este transbordador.");
  await expect(page.getByLabel("Lugares ocupados")).toHaveText("2/40");
});
