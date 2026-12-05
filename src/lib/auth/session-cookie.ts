import type { Role } from "@/domain/auth/roles";

/**
 * Cookie de sesión. `HttpOnly` (JavaScript no la puede leer), `SameSite=Lax` (no viaja en
 * peticiones de otros sitios) y `Secure` en producción (solo por HTTPS).
 * Solo contiene el token aleatorio; el usuario y su rol se buscan en la tabla `sessions`.
 *
 * - Pasajero: cookie persistente (30 días, `expires: expiresAt`).
 * - Personal (ADMIN, SUPERADMIN, DRIVER): cookie de sesión del navegador (sin `expires` ni
 *   `maxAge`), para que al cerrar el navegador deba volver a iniciar sesión.
 */
export const SESSION_COOKIE = "paso_session";

export function sessionCookieOptions(expiresAt: Date, role: Role = "PASSENGER") {
  const base = {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax" as const,
    path: "/",
  };
  if (role === "PASSENGER") {
    return { ...base, expires: expiresAt };
  }
  return base;
}

/**
 * Cookie que identifica a la computadora del muelle (RF-011). Dura 400 días (el máximo que
 * permiten los navegadores). En la base solo se guarda su hash, en `authorized_devices`.
 */
export const DEVICE_COOKIE = "paso_device";

export function deviceCookieOptions() {
  return {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax" as const,
    path: "/",
    maxAge: 400 * 24 * 60 * 60,
  };
}
