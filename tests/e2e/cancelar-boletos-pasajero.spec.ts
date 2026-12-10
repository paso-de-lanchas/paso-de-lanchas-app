/**
 * Cancelación de boletos por el pasajero desde la app (Tarea 27):
 * el admin escanea el QR del pasajero y cobra 2 boletos en Villa Allende (lancha E2E-L1);
 * luego el pasajero inicia sesión, abre «Cancelar boletos», cancela 1 boleto y ve el reembolso.
 */
import { execSync } from "node:child_process";

import { expect, test } from "@playwright/test";

import { login, loginFromAuthorizedComputer } from "./auth-helpers";

test.describe.configure({ mode: "serial" });

function boardingScript(args = ""): string {
  const output = execSync(`npx tsx scripts/dev-e2e-boarding.ts ${args}`, { encoding: "utf8" });
  return (JSON.parse(output.trim().split("\n").at(-1)!) as { qr: string }).qr;
}

test("el pasajero aborda con 2 boletos, abre Cancelar boletos, cancela 1 y ve el reembolso", async ({
  browser,
}) => {
  test.slow();
  boardingScript(); // Lancha E2E-L1 en Villa Allende (capacidad 5) + pasajero.abordaje con $100

  // 1) Admin cobra 2 boletos con QR en taquilla.
  const adminContext = await browser.newContext();
  const adminPage = await adminContext.newPage();
  await adminPage.goto("/login");
  await loginFromAuthorizedComputer(adminPage, "admin.val@pasolanchas.test");
  await expect(adminPage).toHaveURL(/\/admin/);
  await adminPage.goto("/admin/taquilla");

  const qrField = adminPage.getByRole("textbox", { name: /código qr/i });
  const qr = boardingScript("--qr-only");
  await qrField.fill(qr);
  await qrField.press("Enter");

  const preview = adminPage.getByRole("form", { name: "Vista previa del abordaje" });
  await expect(preview).toBeVisible();
  await preview.getByRole("button", { name: "Agregar un boleto" }).click();
  await expect(preview.getByLabel("Cantidad de boletos")).toHaveText("2");
  await preview.getByRole("button", { name: "Cobrar 2 boletos" }).click();
  await expect(adminPage.getByRole("status", { name: "Abordaje registrado" })).toBeVisible();
  await adminContext.close();

  // 2) Pasajero entra a /pasajero, abre «Cancelar boletos», cancela 1 y ve el reembolso.
  const passengerContext = await browser.newContext();
  const passengerPage = await passengerContext.newPage();
  await passengerPage.goto("/login");
  await login(passengerPage, "pasajero.abordaje@pasolanchas.test");
  await expect(passengerPage).toHaveURL(/\/pasajero/);

  await expect(passengerPage.getByText(/2 boletos/i)).toBeVisible();
  await passengerPage.getByRole("button", { name: "Cancelar boletos" }).click();

  const dialog = passengerPage.getByRole("dialog");
  await expect(dialog).toBeVisible();
  await expect(dialog.getByText(/Se cancelan primero los boletos más baratos/i)).toBeVisible();
  await expect(dialog.getByText(/Te reembolsamos/i)).toBeVisible();

  await dialog.getByRole("button", { name: "Cancelar 1 boleto" }).click();

  const resultBanner = dialog.getByRole("status", { name: "Resultado de cancelación" });
  await expect(resultBanner).toBeVisible();
  await expect(resultBanner).toContainText(/Cancelaste 1 boleto/i);
  await expect(resultBanner).toContainText(/Te reembolsamos/i);

  await dialog.getByRole("button", { name: "Listo" }).click();
  await expect(dialog).toBeHidden();
  await passengerContext.close();
});

test("en transbordador abordando: el pasajero ve que no hay reembolso, cancela y su saldo no cambia", async ({
  browser,
}) => {
  test.slow();
  boardingScript("--ferry"); // Transbordador E2E-T1 en Villa Allende + pasajero.abordaje con $100

  // 1) Admin cobra 1 boleto en transbordador con QR en taquilla.
  const adminContext = await browser.newContext();
  const adminPage = await adminContext.newPage();
  await adminPage.goto("/login");
  await loginFromAuthorizedComputer(adminPage, "admin.val@pasolanchas.test");
  await expect(adminPage).toHaveURL(/\/admin/);
  await adminPage.goto("/admin/taquilla?tipo=transbordador");

  const qrField = adminPage.getByRole("textbox", { name: /código qr/i });
  const qr = boardingScript("--qr-only");
  await qrField.fill(qr);
  await qrField.press("Enter");

  const preview = adminPage.getByRole("form", { name: "Vista previa del abordaje" });
  await expect(preview).toBeVisible();
  await preview.getByRole("button", { name: /Cobrar 1 boleto/i }).click();
  await expect(adminPage.getByRole("status", { name: "Abordaje registrado" })).toBeVisible();
  await adminContext.close();

  // 2) Pasajero entra a /pasajero, lee su saldo, abre «Cancelar boletos» y ve que no hay reembolso.
  const passengerContext = await browser.newContext();
  const passengerPage = await passengerContext.newPage();
  await passengerPage.goto("/login");
  await login(passengerPage, "pasajero.abordaje@pasolanchas.test");
  await expect(passengerPage).toHaveURL(/\/pasajero/);

  const balanceRegion = passengerPage.getByRole("region", { name: "Tu saldo" });
  const balanceTextBefore = await balanceRegion.innerText();
  const balanceBeforeMatch = balanceTextBefore.match(/\$\d[\d,]*\.\d{2}/);
  expect(balanceBeforeMatch).not.toBeNull();
  const balanceBefore = balanceBeforeMatch![0];

  await passengerPage.getByRole("button", { name: "Cancelar boletos" }).click();

  const dialog = passengerPage.getByRole("dialog");
  await expect(dialog).toBeVisible();
  await expect(dialog.getByText(/En el transbordador no hay reembolso: perderás/i)).toBeVisible();
  await expect(dialog.getByText(/El abordaje ya cerró/i)).toHaveCount(0);

  await dialog.getByRole("button", { name: "Cancelar sin reembolso" }).click();

  const resultBanner = dialog.getByRole("status", { name: "Resultado de cancelación" });
  await expect(resultBanner).toBeVisible();
  await expect(resultBanner).toContainText(/En el transbordador no hay reembolso/i);

  await dialog.getByRole("button", { name: "Listo" }).click();
  await expect(dialog).toBeHidden();

  // 3) Verifica que su saldo no cambió tras recargar.
  await passengerPage.reload();
  await expect(passengerPage.getByRole("region", { name: "Tu saldo" })).toContainText(
    balanceBefore,
  );
  await passengerContext.close();
});
