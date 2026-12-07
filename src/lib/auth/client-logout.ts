import { logoutAction } from "@/app/login/actions";
import { clearOfflineData } from "@/lib/offline-storage";

/**
 * Cierra sesión desde un componente cliente: primero borra del navegador el QR y los datos
 * sin conexión (`qr:*`, `snap:*`), luego revoca la sesión en el servidor y redirige a `/login`
 * reemplazando la entrada del historial.
 */
export async function performClientLogout(): Promise<void> {
  await clearOfflineData();
  await logoutAction();
}
