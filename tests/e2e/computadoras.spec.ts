/**
 * Computadoras del muelle (issue #42 + rediseño): un administrador nuevo define su contraseña con
 * el enlace de invitación, intenta entrar desde una computadora desconocida, el superadministrador
 * la aprueba en su pantalla, el administrador entra, y al revocarla (con confirmación) pierde la sesión.
 * Usa las cuentas de `prisma/seed.ts` (corre `npm run db:seed` antes) y Docker Mailpit.
 */
import { expect, test } from "@playwright/test";

import { DEVICE_PENDING, login, loginFromAuthorizedComputer } from "./auth-helpers";
import { readLatestEmail } from "./support";

test("el superadministrador aprueba y revoca la computadora de un administrador", async ({
  page,
  browser,
  request,
}) => {
  test.slow();
  const stamp = Date.now();
  const adminName = `Admin E2E ${stamp}`;
  const adminEmail = `admin.e2e.${stamp}@pasolanchas.test`;
  const adminPassword = `admin-e2e-${stamp}`;

  // 1. El superadministrador crea la cuenta del administrador (issue #41).
  await page.goto("/login");
  await loginFromAuthorizedComputer(page, "superadmin@pasolanchas.test");
  await expect(page).toHaveURL(/\/superadmin$/);
  await page.goto("/superadmin/personal/nuevo");
  await page.getByRole("textbox", { name: "Nombre completo" }).fill(adminName);
  await page.getByRole("textbox", { name: "Correo electrónico" }).fill(adminEmail);
  await page.getByRole("textbox", { name: "Celular" }).fill("921 555 0202");
  await page.getByRole("combobox", { name: "Muelle" }).selectOption({ label: "Villa Allende" });
  await page.getByRole("button", { name: "Crear cuenta" }).click();
  await expect(page.getByText("Cuenta creada")).toBeVisible();

  // El administrador activa su cuenta definiendo su contraseña desde el correo de invitación.
  const mailText = await readLatestEmail(request, adminEmail);
  const inviteLink = mailText.match(/https?:\/\/\S+\/recuperar\/\S+/)?.[0];
  expect(inviteLink).toBeTruthy();

  const adminContext = await browser.newContext();
  const adminPage = await adminContext.newPage();
  await adminPage.goto(inviteLink!);
  await adminPage.getByLabel("Contraseña nueva", { exact: true }).fill(adminPassword);
  await adminPage.getByLabel("Repite la contraseña nueva").fill(adminPassword);
  await adminPage.getByRole("button", { name: "Guardar contraseña" }).click();
  await expect(adminPage.getByText("¡Listo! Tu contraseña cambió.")).toBeVisible();

  // 2. El administrador intenta entrar desde su computadora (otro navegador): queda pendiente.
  await adminPage.goto("/login");
  await login(adminPage, adminEmail, adminPassword);
  await expect(adminPage.getByText(DEVICE_PENDING)).toBeVisible();

  // 3. El superadministrador ve la solicitud y la aprueba con nombre y muelle.
  await page.goto("/superadmin/computadoras");
  const pendingReq = page.getByRole("article", { name: `Computadora de ${adminName}` });
  await expect(pendingReq.getByText(adminEmail)).toBeVisible();
  await expect(pendingReq.getByRole("combobox", { name: "Muelle" })).toHaveValue(/.+/);
  await pendingReq.getByRole("textbox", { name: "Nombre" }).fill(`Taquilla E2E ${stamp}`);
  await pendingReq.getByRole("button", { name: "Aprobar" }).click();
  await expect(pendingReq).toHaveCount(0);

  // 4. Ya entra a su panel de administración.
  await login(adminPage, adminEmail, adminPassword);
  await expect(adminPage).toHaveURL(/\/admin$/);

  // 5. Al revocarla con confirmación, su sesión deja de servir y no puede volver a entrar desde ahí.
  await page.goto("/superadmin/computadoras?estado=APPROVED");
  const approved = page.getByRole("article", { name: `Taquilla E2E ${stamp}` });
  await expect(approved.getByText("Villa Allende")).toBeVisible();
  // Si el clic llega antes de que la página termine de hidratarse, se pierde: se reintenta.
  const confirmRevoke = approved.getByRole("button", { name: "Confirmar revocación" });
  await expect(async () => {
    await approved.getByRole("button", { name: "Revocar" }).click();
    await expect(confirmRevoke).toBeVisible({ timeout: 2_000 });
  }).toPass({ timeout: 20_000 });
  await confirmRevoke.click();
  await expect(approved).toHaveCount(0);

  await adminPage.reload();
  await expect(adminPage).toHaveURL(/\/login/);
  await login(adminPage, adminEmail, adminPassword);
  await expect(adminPage.getByText("El acceso desde esta computadora fue retirado")).toBeVisible();

  await page.goto("/superadmin/computadoras?estado=REVOKED");
  await expect(page.getByRole("article", { name: `Taquilla E2E ${stamp}` })).toBeVisible();
  await adminContext.close();
});
