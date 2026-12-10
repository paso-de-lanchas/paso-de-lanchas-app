/**
 * Escaneo del QR en la taquilla (#44), de punta a punta: el lector USB "escribe" el QR,
 * se cobra, se asigna el lugar y el pasajero lo ve en su celular.
 * Los datos los prepara scripts/dev-e2e-boarding.ts (muelle de Villa Allende).
 */
import { execSync } from "node:child_process";

import { expect, test } from "@playwright/test";

import { login, loginFromAuthorizedComputer } from "./auth-helpers";

const PASSENGER = "pasajero.abordaje@pasolanchas.test";

// Todas las pruebas de taquilla usan la misma salida de pruebas: corren en serie.
test.describe.configure({ mode: "serial" });

function boardingScript(args = ""): string {
  const output = execSync(`npx tsx scripts/dev-e2e-boarding.ts ${args}`, { encoding: "utf8" });
  return (JSON.parse(output.trim().split("\n").at(-1)!) as { qr: string }).qr;
}

test("el admin escanea el QR: cobra, asigna lugar y el pasajero lo ve", async ({
  page,
  browser,
}) => {
  test.slow();
  boardingScript(); // salida abordando + pasajero con $100 y credencial QR

  await page.goto("/login");
  await loginFromAuthorizedComputer(page, "admin.val@pasolanchas.test");
  await expect(page).toHaveURL(/\/admin/);
  await page.goto("/admin/taquilla");

  await expect(page.getByRole("button", { name: "Lancha", pressed: true })).toBeVisible();
  await expect(page.getByRole("button", { name: "Transbordador", pressed: false })).toBeVisible();
  await expect(
    page.getByRole("region", { name: "Embarcación abordando" }).getByText("Lancha de pruebas"),
  ).toBeVisible();
  await expect(page.getByLabel("Lugares ocupados")).toHaveText("0/5");

  // Un QR inventado se rechaza sin cobrar.
  const qrField = page.getByRole("textbox", { name: /código qr/i });
  await qrField.fill("PL1.00000000-0000-4000-8000-000000000000.123456");
  await qrField.press("Enter");
  await expect(page.getByRole("alert", { name: "Escaneo rechazado" })).toContainText(
    "QR no válido",
  );

  // El QR vigente abre la vista previa y al confirmar cobra y asigna el lugar 1.
  const qr = boardingScript("--qr-only");
  await qrField.fill(qr);
  await qrField.press("Enter");
  await page.getByRole("button", { name: "Cobrar 1 boleto" }).click();
  const confirmation = page.getByRole("status", { name: "Abordaje registrado" });
  await expect(confirmation).toContainText("Pasajera de abordaje");
  await expect(confirmation).toContainText("Lugar 1");
  await expect(page.getByLabel("Lugares ocupados")).toHaveText("1/5");

  // El mismo QR otra vez: no se cobra dos veces.
  await qrField.fill(qr);
  await qrField.press("Enter");
  await expect(page.getByRole("alert", { name: "Escaneo rechazado" })).toContainText(
    /ya abordó|ya se usó/,
  );
  await expect(page.getByLabel("Lugares ocupados")).toHaveText("1/5");

  // El pasajero ve su lugar en el celular.
  const passengerContext = await browser.newContext();
  const passengerPage = await passengerContext.newPage();
  await passengerPage.goto("/login");
  await login(passengerPage, PASSENGER);
  await expect(passengerPage).toHaveURL(/\/pasajero/);
  const notice = passengerPage.getByRole("status", { name: "Tu abordaje" });
  await expect(notice).toContainText("Lugar 1");
  await expect(notice).toContainText("Lancha de pruebas");
  await passengerContext.close();
});

test("sin sesión de admin no se puede abrir la taquilla", async ({ page }) => {
  await page.goto("/admin/taquilla");
  await expect(page).toHaveURL(/\/login/);
});

test("un pasajero no puede consultar la taquilla ni el abordaje de otro", async ({ page }) => {
  // El primer inicio de sesión compila la ruta y Argon2 es lento a propósito: más margen.
  test.slow();
  await page.goto("/login");
  await login(page, "pasajero@pasolanchas.test");
  await expect(page).toHaveURL(/\/pasajero/);
  await page.goto("/admin/taquilla");
  await expect(page).toHaveURL(/\/pasajero/);
  // La API solo devuelve el abordaje del pasajero de la sesión.
  const response = await page.request.get("/api/pasajero/abordaje");
  expect(response.status()).toBe(200);
  const body = (await response.json()) as { boarding: { vesselName: string } | null };
  expect(body.boarding?.vesselName).not.toBe("Lancha de pruebas");
});

test("vender 2 boletos, cancelar 1: mensaje y comprobante", async ({ page }) => {
  test.slow();
  boardingScript(); // salida abordando de pruebas
  await page.goto("/login");
  await loginFromAuthorizedComputer(page, "admin.val@pasolanchas.test");
  await expect(page).toHaveURL(/\/admin/);
  await page.goto("/admin/taquilla");
  await page.getByRole("button", { name: "Agregar uno de General" }).click();
  await page.getByRole("button", { name: /Revisar compra \(2 boletos\)/i }).click();

  const review = page.getByRole("region", { name: "Confirma la compra" });
  await expect(review).toBeVisible();
  await expect(review).toContainText("2 × General · $10.00");
  await expect(review).toContainText("$20.00");
  // Antes de confirmar no se creó ninguna venta ni cambió la ocupación.
  await expect(page.getByLabel("Lugares ocupados")).toHaveText("0/5");

  await review.getByRole("button", { name: "Confirmar compra" }).click();
  await expect(page.getByLabel("Lugares ocupados")).toHaveText("2/5");
  await expect(page.getByText("Se devolverán $10.00 en efectivo").first()).toBeVisible();
  await page.getByText("Cancelar este abordaje").first().click();
  const motivo = page.getByRole("textbox", { name: /Motivo obligatorio/i });
  await motivo.first().fill("Error de captura");
  await page.getByRole("button", { name: "Cancelar abordaje" }).first().click();

  const confirmDialog = page.getByRole("dialog", { name: "¿Confirmar cancelación del abordaje?" });
  await expect(confirmDialog).toBeVisible();
  await expect(confirmDialog).toContainText("Se devolverán $10.00 en efectivo");
  await confirmDialog.getByRole("button", { name: "Confirmar cancelación" }).click();

  await expect(
    page.getByText("Abordaje cancelado. Se devolvieron $10.00 en efectivo."),
  ).toBeVisible();
  await expect(page.getByText("(Cancelado)")).toHaveCount(1);
  await expect(page.getByLabel("Lugares ocupados")).toHaveText("1/5");
});

test("cancelar en taquilla con abordaje cerrado avisa y cancela sin devolución", async ({
  page,
}) => {
  test.slow();
  boardingScript(); // salida abordando de pruebas en Villa Allende
  await page.goto("/login");
  await loginFromAuthorizedComputer(page, "admin.val@pasolanchas.test");
  await expect(page).toHaveURL(/\/admin/);

  // Vende 1 boleto en efectivo.
  await page.goto("/admin/taquilla");
  await page.getByRole("button", { name: /Revisar compra \(1 boleto\)/i }).click();
  await page
    .getByRole("region", { name: "Confirma la compra" })
    .getByRole("button", { name: "Confirmar compra" })
    .click();
  await expect(page.getByLabel("Lugares ocupados")).toHaveText("1/5");

  // Cierra el abordaje desde Operación del muelle.
  await page.goto("/admin/operacion");
  await page
    .getByRole("button", { name: /Cerrar abordaje/i })
    .first()
    .click();
  await expect(page.getByText(/Abordaje cerrado/i).first()).toBeVisible();

  // Regresa a Taquilla: el boleto sigue cancelable, pero sin devolución.
  await page.goto("/admin/taquilla");
  await expect(page.getByText("Sin devolución: el abordaje ya cerró").first()).toBeVisible();
  await page.getByText("Cancelar este abordaje").first().click();
  const motivo = page.getByRole("textbox", { name: /Motivo obligatorio/i });
  await motivo.first().fill("El pasajero decidió bajarse");
  await page.getByRole("button", { name: "Cancelar abordaje" }).first().click();

  const confirmDialog = page.getByRole("dialog", { name: "¿Confirmar cancelación del abordaje?" });
  await expect(confirmDialog).toBeVisible();
  await expect(confirmDialog).toContainText("Sin devolución: el abordaje ya cerró");
  await confirmDialog.getByRole("button", { name: "Confirmar cancelación" }).click();

  await expect(
    page.getByText("Abordaje cancelado sin devolución (el abordaje ya cerró)."),
  ).toBeVisible();
});

test("venta en efectivo: Corregir conserva contadores, actualiza la segunda vista previa y no cobra antes de confirmar", async ({
  page,
}) => {
  test.slow();
  boardingScript(); // salida abordando de pruebas (0/5 lugares ocupados)
  await page.goto("/login");
  await loginFromAuthorizedComputer(page, "admin.val@pasolanchas.test");
  await expect(page).toHaveURL(/\/admin/);
  await page.goto("/admin/taquilla");

  await expect(page.getByLabel("Lugares ocupados")).toHaveText("0/5");

  // 1 General (por defecto) + 1 Estudiante = $15.00; efectivo recibido $50.00 (cambio $35.00).
  await page.getByRole("button", { name: "Agregar uno de Estudiante" }).click();
  await page.getByRole("button", { name: "$50", exact: true }).click();
  await page.getByRole("button", { name: /Revisar compra \(2 boletos\)/i }).click();

  const firstReview = page.getByRole("region", { name: "Confirma la compra" });
  await expect(firstReview).toBeVisible();
  await expect(firstReview).toContainText("1 × General · $10.00");
  await expect(firstReview).toContainText("1 × Estudiante · $5.00");
  await expect(firstReview).toContainText("$15.00");
  await expect(firstReview).toContainText("$50.00");
  await expect(firstReview).toContainText("$35.00");
  // Antes de confirmar no se registra ninguna venta.
  await expect(page.getByLabel("Lugares ocupados")).toHaveText("0/5");

  // Corregir regresa al formulario conservando los contadores y el efectivo capturado.
  await firstReview.getByRole("button", { name: "Corregir" }).click();
  await expect(firstReview).toBeHidden();
  await expect(page.getByLabel("Cantidad de General")).toHaveText("1");
  await expect(page.getByLabel("Cantidad de Estudiante")).toHaveText("1");
  await expect(page.getByLabel("Lugares ocupados")).toHaveText("0/5");

  // Sumar 1 General más → 2 General + 1 Estudiante = $25.00 (cambio $25.00).
  await page.getByRole("button", { name: "Agregar uno de General" }).click();
  await page.getByRole("button", { name: /Revisar compra \(3 boletos\)/i }).click();

  const secondReview = page.getByRole("region", { name: "Confirma la compra" });
  await expect(secondReview).toBeVisible();
  await expect(secondReview).toContainText("2 × General · $10.00");
  await expect(secondReview).toContainText("1 × Estudiante · $5.00");
  await expect(secondReview).toContainText("$25.00");
  await expect(page.getByLabel("Lugares ocupados")).toHaveText("0/5");

  await secondReview.getByRole("button", { name: "Confirmar compra" }).click();
  await expect(page.getByRole("status", { name: "Venta registrada" })).toContainText("$25.00");
  await expect(page.getByLabel("Lugares ocupados")).toHaveText("3/5");
});
