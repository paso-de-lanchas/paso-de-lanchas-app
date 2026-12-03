import { PrismaNotificationRepository } from "@/infrastructure/notifications/prisma-notification-repository";
import { requireApiRole } from "@/lib/auth/require-role";

/** Consulta ligera del total de notificaciones sin leer del pasajero autenticado. */
export async function GET() {
  const auth = await requireApiRole("PASSENGER");
  if (!auth.ok) return auth.response;

  const repo = new PrismaNotificationRepository();
  const unreadCount = await repo.countUnreadByUserId(auth.user.id);

  return Response.json({ unreadCount }, { headers: { "Cache-Control": "no-store" } });
}
