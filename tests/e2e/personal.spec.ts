/**
 * Cuentas del personal (issue #41 + rediseño de superadministración):
 * El superadministrador crea un chofer, se envía invitación por correo con enlace de un solo uso
 * (leído desde Mailpit en http://localhost:8025), el chofer define su contraseña, entra a /chofer
 * y al desactivarlo pierde la sesión al instante.
 * Usa las cuentas de `prisma/seed.ts` (corre `npm run db:seed` antes) y Docker Mailpit.
 */
import { expect, test } from "@playwright/test";

import { login, loginFromAuthorizedComputer } from "./auth-helpers";
import { readLatestEmail } from "./support";

test("el superadministrador invita a un chofer por enlace de un solo uso y luego lo desactiva", async ({
  page,
  browser,
  request,
}) => {
  test.slow();
  const email = `chofer.e2e.${Date.now()}@pasolanchas.test`;

  await page.goto("/login");
  await loginFromAuthorizedComputer(page, "superadmin@pasolanchas.test");
  await expect(page).toHaveURL(/\/superadmin$/);
  await page
    .getByRole("navigation", { name: "Navegación principal" })
    .getByRole("link", { name: "Cuentas" })
    .click();
  await expect(page).toHaveURL(/\/superadmin\/personal$/);
  await page.getByRole("link", { name: "+ Nueva cuenta" }).click();
  await expect(page).toHaveURL(/\/superadmin\/personal\/nuevo$/);

  await page.getByRole("radio", { name: "Chofer" }).check({ force: true });
  await page.getByRole("textbox", { name: "Nombre completo" }).fill("Chofer de Playwright");
  await page.getByRole("textbox", { name: "Correo electrónico" }).fill(email);
  await page.getByRole("textbox", { name: "Celular" }).fill("921 555 0101");
  await page.getByRole("button", { name: "Crear cuenta" }).click();
  // La tabla de abajo puede traer otras cuentas pendientes de corridas anteriores: se revisa el aviso.
  const created = page.getByRole("status").filter({ hasText: "Cuenta creada" });
  await expect(created).toBeVisible();
  await expect(created).toContainText("Pendiente de primer acceso");

  // El chofer lee el enlace de invitación de un solo uso en Mailpit y define su contraseña.
  const mailText = await readLatestEmail(request, email);
  const inviteLink = mailText.match(/https?:\/\/\S+\/recuperar\/\S+/)?.[0];
  expect(inviteLink).toBeTruthy();

  const driverContext = await browser.newContext();
  const driverPage = await driverContext.newPage();
  await driverPage.goto(inviteLink!);
  await driverPage.getByLabel("Contraseña nueva", { exact: true }).fill("chofer-nueva-2026");
  await driverPage.getByLabel("Repite la contraseña nueva").fill("chofer-nueva-2026");
  await driverPage.getByRole("button", { name: "Guardar contraseña" }).click();
  await expect(driverPage.getByText("¡Listo! Tu contraseña cambió.")).toBeVisible();

  // El chofer inicia sesión con su contraseña recién definida y entra directo a /chofer.
  await driverPage.goto("/login");
  await login(driverPage, email, "chofer-nueva-2026");
  await expect(driverPage).toHaveURL(/\/chofer$/);

  // El superadministrador lo desactiva: su sesión deja de servir.
  await page.getByRole("link", { name: "Ver la cuenta" }).click();
  await expect(page.getByRole("heading", { name: "Chofer de Playwright" })).toBeVisible();
  await page.getByRole("button", { name: "Desactivar cuenta" }).click();
  await expect(page.getByText("Cuenta desactivada. Se cerraron sus sesiones.")).toBeVisible();
  await expect(page.getByRole("button", { name: "Reactivar cuenta" })).toBeVisible();

  await driverPage.reload();
  await expect(driverPage).toHaveURL(/\/login/);
  await login(driverPage, email, "chofer-nueva-2026");
  await expect(driverPage.getByText("Tu cuenta está bloqueada o inactiva")).toBeVisible();
  await driverContext.close();
});

test("el chofer del seed con contraseña temporal solo puede cambiarla", async ({ page }) => {
  await page.goto("/chofer");
  await expect(page).toHaveURL(/\/login/);
  await login(page, "chofer.temporal@pasolanchas.test");
  await expect(page).toHaveURL(/\/cuenta\/cambiar-contrasena$/);
  await expect(page.getByText("Tu contraseña es temporal")).toBeVisible();
});
