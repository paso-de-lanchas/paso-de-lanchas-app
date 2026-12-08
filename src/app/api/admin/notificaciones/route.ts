import { createListAdminNotifications } from "@/application/admin-notifications/list-admin-notifications";
import { PrismaAdminNotificationsReader } from "@/infrastructure/admin-notifications/prisma-admin-notifications-reader";
import { getCurrentStaffPost } from "@/lib/auth/auth";
import { requireApiRole } from "@/lib/auth/require-role";

/** Devuelve las solicitudes de operación pendientes del muelle/área del administrador. */
export async function GET() {
  const auth = await requireApiRole("ADMIN");
  if (!auth.ok) return auth.response;

  const post = await getCurrentStaffPost(auth.user.id);
  const listAdminNotifications = createListAdminNotifications(new PrismaAdminNotificationsReader());
  const snapshot = await listAdminNotifications({
    dockId: post.dockId,
    area: post.area,
  });

  return Response.json(snapshot, { headers: { "Cache-Control": "no-store" } });
}
