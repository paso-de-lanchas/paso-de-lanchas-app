import { logoutAction } from "@/app/login/actions";
import { clearOfflineData } from "@/lib/offline-storage";
import { unsubscribeBrowserPush } from "@/lib/pwa/push-client";

/**
 * Cierra sesión desde un componente cliente: cancela la suscripción Web Push del navegador
 * (sin bloquear si falla), borra del navegador el QR y los datos sin conexión (`qr:*`, `snap:*`),
 * luego revoca la sesión en el servidor y redirige a `/login` reemplazando el historial.
 */
export async function performClientLogout(): Promise<void> {
  await unsubscribeBrowserPush();
  await clearOfflineData();
  await logoutAction();
}
