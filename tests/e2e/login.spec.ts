/**
 * Iniciar y cerrar sesión por rol (issues #7 y #9). Usa las cuentas de `prisma/seed.ts`:
 * corre `npm run db:seed` antes.
 */
import { expect, test } from "@playwright/test";

import { login, loginFromAuthorizedComputer } from "./auth-helpers";

const accounts = [
  { email: "pasajero@pasolanchas.test", section: "/pasajero", heading: "Pasajero", staff: false },
  {
    email: "chofer1@pasolanchas.test",
    section: "/chofer",
    heading: "Mis embarcaciones",
    staff: false,
  },
  {
    email: "admin.coa@pasolanchas.test",
    section: "/admin",
    heading: "Administrador (taquilla)",
    staff: true,
  },
  {
    email: "superadmin@pasolanchas.test",
    section: "/superadmin",
    heading: "Superadministrador",
    staff: true,
  },
];

for (const account of accounts) {
  test(`${account.heading}: entra a su sección y cierra sesión`, async ({ page }) => {
    await page.goto("/login");
    if (account.staff) await loginFromAuthorizedComputer(page, account.email);
    else await login(page, account.email);
    await expect(page).toHaveURL(new RegExp(`${account.section}$`));
    await expect(page.getByRole("heading", { name: account.heading })).toBeVisible();

    if (account.section === "/pasajero") {
      await page.getByRole("link", { name: "Ir a Mi cuenta" }).click();
      await expect(page).toHaveURL(/\/pasajero\/cuenta$/);
    }

    await page.getByRole("button", { name: /^(Salir \()?Cerrar sesión\)?$/ }).click();
    await page.getByRole("button", { name: "Sí, cerrar sesión" }).click();
    await expect(page).toHaveURL(/\/login$/);
    await page.goto(account.section);
    await expect(page).toHaveURL(/\/login\?next=/);
  });
}

test("sin sesión, una sección protegida manda al login y regresa después", async ({ page }) => {
  await page.goto("/chofer");
  await expect(page).toHaveURL(/\/login\?next=%2Fchofer$/);
  await login(page, "chofer1@pasolanchas.test");
  await expect(page).toHaveURL(/\/chofer$/);
});

test("un administrador no entra desde la computadora de otro muelle", async ({ page }) => {
  await page.goto("/login");
  await loginFromAuthorizedComputer(page, "admin.coa@pasolanchas.test");
  await expect(page).toHaveURL(/\/admin$/);
  await page.getByRole("button", { name: /^(Salir \()?Cerrar sesión\)?$/ }).click();
  await page.getByRole("button", { name: "Sí, cerrar sesión" }).click();
  await expect(page).toHaveURL(/\/login$/);

  // Misma computadora (de Coatzacoalcos), administrador de Villa Allende.
  await login(page, "admin.val@pasolanchas.test");
  await expect(page.getByText("Esta computadora es de otro muelle")).toBeVisible();
});

test("contraseña incorrecta muestra un mensaje que no revela si el correo existe", async ({
  page,
}) => {
  await page.goto("/login");
  await login(page, "pasajero@pasolanchas.test", "incorrecta");
  await expect(page.getByText("Correo o contraseña incorrectos.")).toBeVisible();
  await login(page, "nadie@pasolanchas.test", "incorrecta");
  await expect(page.getByText("Correo o contraseña incorrectos.")).toBeVisible();
});

test("un pasajero que abre /admin regresa a su sección", async ({ page }) => {
  await page.goto("/login");
  await login(page, "pasajero@pasolanchas.test");
  await expect(page).toHaveURL(/\/pasajero$/);

  await page.goto("/admin");
  await expect(page).toHaveURL(/\/pasajero$/);

  const session = await page.request.get("/api/auth/session");
  expect((await session.json()).user.role).toBe("PASSENGER");
});

test("la API de sesión responde 401 sin cookie", async ({ request }) => {
  const response = await request.get("/api/auth/session");
  expect(response.status()).toBe(401);
});

test("el administrador cierra sesión desde el menú lateral en cualquier página", async ({
  page,
}) => {
  await page.goto("/login");
  await loginFromAuthorizedComputer(page, "admin.coa@pasolanchas.test");
  await expect(page).toHaveURL(/\/admin$/);
  await page.goto("/admin/caja");
  await page.getByRole("button", { name: /^(Salir \()?Cerrar sesión\)?$/ }).click();
  await page.getByRole("button", { name: "Sí, cerrar sesión" }).click();
  await expect(page).toHaveURL(/\/login$/);
});
