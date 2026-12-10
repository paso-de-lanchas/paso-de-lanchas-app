import { defineConfig, devices } from "@playwright/test";

// Pruebas de punta a punta (abren un navegador): `npm run test:e2e`.
// La primera vez instala el navegador con: npx playwright install chromium
const ABORDAJE_VILLA_ALLENDE =
  /(taquilla|qr-varios-boletos|cancelar-boletos-pasajero|lista-pasajeros|ingresos-por-dia|reabrir-abordaje|caja)\.spec\.ts/;

export default defineConfig({
  testDir: "tests/e2e",
  // Prepara las cuentas de prueba de contraseña en la base local (una vez por corrida).
  globalSetup: "./tests/e2e/global-setup.ts",
  fullyParallel: true,
  // Argon2 es lento a propósito: con demasiados navegadores a la vez los inicios de sesión se pasan
  // del tiempo límite. En local se limitan a 4.
  workers: process.env.CI ? undefined : 4,
  retries: process.env.CI ? 2 : 0,
  // El servidor de desarrollo compila cada ruta la primera vez y Argon2 es lento a propósito:
  // con varias pruebas en paralelo, un inicio de sesión puede tardar más de 5 s.
  expect: { timeout: 10_000 },
  reporter: process.env.CI ? "github" : "list",
  use: {
    baseURL: "http://localhost:3000",
    locale: "es-MX",
    timezoneId: "America/Mexico_City",
    trace: "on-first-retry",
  },
  projects: [
    // El pasajero usa celular: probamos en tamaño de teléfono.
    {
      name: "celular",
      use: { ...devices["Pixel 7"] },
      testIgnore: [/flujo-completo|chofer-confirmaciones/, ABORDAJE_VILLA_ALLENDE],
    },
    // Estas pruebas comparten el pasajero de abordaje, la taquilla, la caja y la salida abordando de
    // Villa Allende (una por muelle y tipo): en paralelo se borraban los datos entre sí. Corren una
    // tras otra, al mismo tiempo que el resto de la suite.
    {
      name: "abordaje-va",
      use: { ...devices["Pixel 7"] },
      testMatch: ABORDAJE_VILLA_ALLENDE,
      workers: 1,
    },
    // El recorrido completo (#71) y el flujo del chofer con confirmaciones usan el abordaje de
    // Coatzacoalcos y el mismo chofer de prueba: corren solos, uno tras otro, al final.
    {
      name: "flujo",
      use: { ...devices["Pixel 7"] },
      testMatch: /flujo-completo/,
      dependencies: ["celular"],
    },
    {
      name: "flujo-chofer",
      use: { ...devices["Pixel 7"] },
      testMatch: /chofer-confirmaciones/,
      dependencies: ["flujo"],
    },
  ],
  webServer: {
    command: "npm run dev",
    url: "http://localhost:3000",
    reuseExistingServer: !process.env.CI,
    timeout: 120_000,
  },
});
