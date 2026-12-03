import type { Metadata } from "next";

import { createListPassengerNotifications } from "@/application/notifications/list-passenger-notifications";
import { serializeNotifications } from "@/domain/notifications/notification";
import { PrismaNotificationRepository } from "@/infrastructure/notifications/prisma-notification-repository";
import { requireRole } from "@/lib/auth/require-role";

import { NotificationsCenter } from "../notifications-center";

export const metadata: Metadata = { title: "Notificaciones" };

export default async function PassengerNotificationsPage() {
  const user = await requireRole("PASSENGER");
  const repo = new PrismaNotificationRepository();
  const notifications = await createListPassengerNotifications({ repo })(user.id);

  return (
    <main className="mx-auto flex w-full max-w-2xl flex-1 flex-col px-4 pt-[max(env(safe-area-inset-top),1.25rem)] pb-6">
      <NotificationsCenter initial={serializeNotifications(notifications)} />
    </main>
  );
}
