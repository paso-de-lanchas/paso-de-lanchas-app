import { logoutAction } from "@/app/login/actions";
import { clearOfflineData } from "@/lib/offline-storage";
import { unsubscribeBrowserPush } from "@/lib/pwa/push-client";

/**
 * Limpia del navegador la suscripción Web Push (sin bloquear si falla) y los datos guardados
 * para uso sin conexión (`qr:*` y `snap:*` en IndexedDB y avisos locales).
 */
export async function clearClientSessionData(): Promise<void> {
  await unsubscribeBrowserPush();
  await clearOfflineData();
}

/**
 * Cierra sesión desde un componente cliente: cancela la suscripción Web Push del navegador
 * (sin bloquear si falla), borra del navegador el QR y los datos sin conexión (`qr:*`, `snap:*`),
 * luego revoca la sesión en el servidor y redirige a `/login` reemplazando el historial.
 */
export async function performClientLogout(): Promise<void> {
  await clearClientSessionData();
  await logoutAction();
}
