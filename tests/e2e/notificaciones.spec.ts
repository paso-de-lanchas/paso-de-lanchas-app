/** Notificaciones al pasajero: recargas (RF-106), avisos (RF-107) y preferencias (RF-109). */
import { expect, test } from "@playwright/test";

import { E2E_ACCOUNTS } from "./accounts";
import { login, loginFromAuthorizedComputer } from "./auth-helpers";

// Las dos pruebas usan pasajero@pasolanchas.test y una apaga y prende sus notificaciones: en serie.
test.describe.configure({ mode: "serial" });

test("el pasajero recibe notificación al acreditarse una recarga, la marca como leída y gestiona preferencias", async ({
  browser,
  page,
}) => {
  test.slow();

  // 1. El administrador acredita una recarga en efectivo al pasajero de prueba (RF-106)
  const adminContext = await browser.newContext();
  const adminPage = await adminContext.newPage();
  await adminPage.goto("/login");
  await loginFromAuthorizedComputer(adminPage, "admin.coa@pasolanchas.test");
  await expect(adminPage).toHaveURL(/\/admin/);

  await adminPage.goto("/admin/recargas");
  await adminPage.getByLabel("Correo o celular del pasajero").fill("pasajero@pasolanchas.test");
  await adminPage.getByRole("button", { name: "Buscar pasajero" }).click();
  await expect(adminPage.getByRole("heading", { name: "Pasajera de prueba" })).toBeVisible();

  await adminPage.locator("#cash-top-up-amount").fill("50");
  await adminPage.getByRole("button", { name: "Registrar recarga" }).click();
  await expect(adminPage.getByRole("status")).toContainText("Recarga");
  await adminContext.close();

  // 2. El pasajero entra a /pasajero y abre Notificaciones desde la campana del encabezado
  await page.goto("/login");
  await login(page, "pasajero@pasolanchas.test");
  await expect(page).toHaveURL(/\/pasajero/);

  await page.getByRole("link", { name: /Notificaciones/i }).click();
  await expect(page).toHaveURL(/\/pasajero\/notificaciones/);

  const notifSection = page.locator("section", {
    has: page.getByRole("heading", { name: "Notificaciones", exact: true }),
  });
  await expect(notifSection).toBeVisible();
  // La cuenta semilla puede traer notificaciones de corridas anteriores y de avisos que otras
  // pruebas publican en paralelo: se cuentan solo las recargas de $50 sin leer (las crea esta prueba).
  const unreadRecharges = notifSection
    .locator("li", { hasText: "$50.00 MXN" })
    .filter({ has: page.getByRole("button", { name: "Marcar como leída" }) });
  await expect(unreadRecharges.first()).toBeVisible();
  await expect(notifSection.getByLabel("Contador de notificaciones sin leer")).toContainText(
    "sin leer",
  );
  const before = await unreadRecharges.count();

  await unreadRecharges.first().getByRole("button", { name: "Marcar como leída" }).click();
  await expect(unreadRecharges).toHaveCount(before - 1);

  // 3. El pasajero abre Mi cuenta y desactiva/reactiva las notificaciones (RF-109)
  await page.getByRole("link", { name: /Configurar notificaciones en Mi cuenta/i }).click();
  await expect(page).toHaveURL(/\/pasajero\/cuenta/);

  const toggle = page.getByRole("switch", { name: "Activar o desactivar notificaciones" });
  await expect(toggle).toHaveAttribute("aria-checked", "true");

  await toggle.click();
  await expect(toggle).toHaveAttribute("aria-checked", "false");
  await expect(page.getByRole("status")).toContainText("Notificaciones desactivadas");

  // Reactivar para dejar la cuenta semilla en su estado original
  await toggle.click();
  await expect(toggle).toHaveAttribute("aria-checked", "true");
});

test("el superadmin publica un aviso y solo los pasajeros con notificaciones activas lo ven en su bandeja (RF-107)", async ({
  browser,
  page,
}) => {
  test.slow();
  const uniqueTitle = `Aviso difusión ${Date.now()}`;

  // 1. Apagar notificaciones a un segundo pasajero (e2e.silencio@pasolanchas.test)
  const mutedContext = await browser.newContext();
  const mutedPage = await mutedContext.newPage();
  await mutedPage.goto("/login");
  await login(mutedPage, E2E_ACCOUNTS.muted.email, E2E_ACCOUNTS.muted.password);
  await expect(mutedPage).toHaveURL(/\/pasajero/);

  await mutedPage.goto("/pasajero/cuenta");
  const mutedToggle = mutedPage.getByRole("switch", {
    name: "Activar o desactivar notificaciones",
  });
  if ((await mutedToggle.getAttribute("aria-checked")) === "true") {
    await mutedToggle.click();
    await expect(mutedToggle).toHaveAttribute("aria-checked", "false");
  }
  await mutedContext.close();

  // 2. El superadministrador publica un aviso inmediato en /superadmin/avisos
  const superContext = await browser.newContext();
  const superPage = await superContext.newPage();
  await superPage.goto("/login");
  await loginFromAuthorizedComputer(superPage, "superadmin@pasolanchas.test");
  await expect(superPage).toHaveURL(/\/superadmin/);

  await superPage.goto("/superadmin/avisos");
  await superPage.getByLabel(/Título del aviso/i).fill(uniqueTitle);
  await superPage
    .getByLabel(/Mensaje para los pasajeros/i)
    .fill("Operación con precaución en ambos muelles.");
  await superPage.getByRole("button", { name: "Publicar aviso" }).click();
  await expect(superPage.getByText("Aviso publicado correctamente.")).toBeVisible();
  await superContext.close();

  // 3. El pasajero con notificaciones activas SÍ ve el aviso en su bandeja
  await page.goto("/login");
  await login(page, "pasajero@pasolanchas.test");
  await expect(page).toHaveURL(/\/pasajero/);
  await page.goto("/pasajero/notificaciones");

  const activeNotifSection = page.locator("section", {
    has: page.getByRole("heading", { name: "Notificaciones", exact: true }),
  });
  const activeItem = activeNotifSection.locator("li", { hasText: uniqueTitle }).first();
  await expect(activeItem).toBeVisible();
  await activeItem.getByRole("button", { name: "Marcar como leída" }).click();

  // 4. El pasajero con notificaciones apagadas NO recibe el aviso en su bandeja
  const verifyMutedContext = await browser.newContext();
  const verifyMutedPage = await verifyMutedContext.newPage();
  await verifyMutedPage.goto("/login");
  await login(verifyMutedPage, E2E_ACCOUNTS.muted.email, E2E_ACCOUNTS.muted.password);
  await expect(verifyMutedPage).toHaveURL(/\/pasajero/);
  await verifyMutedPage.goto("/pasajero/notificaciones");

  const mutedNotifSection = verifyMutedPage.locator("section", {
    has: verifyMutedPage.getByRole("heading", { name: "Notificaciones", exact: true }),
  });
  await expect(mutedNotifSection.getByText(uniqueTitle)).toHaveCount(0);

  // Reactivar notificaciones para dejar la cuenta limpia
  await verifyMutedPage.goto("/pasajero/cuenta");
  const restoreToggle = verifyMutedPage.getByRole("switch", {
    name: "Activar o desactivar notificaciones",
  });
  await restoreToggle.click();
  await expect(restoreToggle).toHaveAttribute("aria-checked", "true");
  await verifyMutedContext.close();
});

test("el superadmin actualiza una tarifa y el pasajero recibe la notificación en su bandeja", async ({
  browser,
  page,
}) => {
  test.slow();

  const superContext = await browser.newContext();
  const superPage = await superContext.newPage();
  let originalAmount = "15.00";
  let changed = false;

  try {
    await superPage.goto("/login");
    await loginFromAuthorizedComputer(superPage, "superadmin@pasolanchas.test");
    await superPage.goto("/superadmin/tarifas");

    await superPage.locator("#fare-selector").selectOption("FERRY:PEDESTRIAN");
    originalAmount = (await superPage.locator("#fare-amount").inputValue()) || "15.00";
    const bumpedAmount = (Number.parseFloat(originalAmount) + 1).toFixed(2);

    await superPage.locator("#fare-amount").fill(bumpedAmount);
    await superPage.getByRole("button", { name: "Revisar cambio" }).click();
    await superPage.getByRole("button", { name: "Confirmar y guardar" }).click();
    await expect(superPage.getByRole("status")).toContainText("Tarifa actualizada");
    changed = true;

    // El pasajero ve la notificación de cambio de tarifa en su bandeja
    await page.goto("/login");
    await login(page, "pasajero@pasolanchas.test");
    await expect(page).toHaveURL(/\/pasajero/);
    await page.goto("/pasajero/notificaciones");

    const notifSection = page.locator("section", {
      has: page.getByRole("heading", { name: "Notificaciones", exact: true }),
    });
    const fareNotif = notifSection
      .locator("li", { hasText: "Cambio de tarifa: Transbordador (Peatón)" })
      .first();
    await expect(fareNotif).toBeVisible();
    await expect(fareNotif).toContainText(`$${bumpedAmount} MXN`);
  } finally {
    if (changed) {
      await superPage.goto("/superadmin/tarifas").catch(() => {});
      await superPage
        .locator("#fare-selector")
        .selectOption("FERRY:PEDESTRIAN")
        .catch(() => {});
      await superPage
        .locator("#fare-amount")
        .fill(originalAmount)
        .catch(() => {});
      await superPage
        .getByRole("button", { name: "Revisar cambio" })
        .click()
        .catch(() => {});
      await superPage
        .getByRole("button", { name: "Confirmar y guardar" })
        .click()
        .catch(() => {});
      await expect(superPage.getByRole("status"))
        .toContainText("Tarifa actualizada")
        .catch(() => {});
    }
    await superContext.close();
  }
});
