"use server";

import { revalidatePath } from "next/cache";

import { createCloseAnnouncement } from "@/application/announcements/close-announcement";
import { createPublishAnnouncement } from "@/application/announcements/publish-announcement";
import { createNotifyServiceAnnouncement } from "@/application/notifications/notify-service-announcement";
import { systemClock } from "@/application/shared/ports";
import { DomainError } from "@/domain/shared/domain-error";
import { PrismaAnnouncementRepository } from "@/infrastructure/announcements/prisma-announcement-repository";
import { PrismaNotificationRepository } from "@/infrastructure/notifications/prisma-notification-repository";
import { getCurrentStaffPost } from "@/lib/auth/auth";
import { assertRole } from "@/lib/auth/require-role";

export interface AnnouncementActionState {
  status: "idle" | "success" | "error";
  message?: string;
}

export async function publishAnnouncementAction(
  _prevState: AnnouncementActionState,
  formData: FormData,
): Promise<AnnouncementActionState> {
  const admin = await assertRole("ADMIN");

  try {
    const now = systemClock.now();
    const fixedClock = { now: () => now };
    const { dockId } = await getCurrentStaffPost(admin.id);
    const repo = new PrismaAnnouncementRepository();
    const publishAnnouncement = createPublishAnnouncement({ repo, clock: fixedClock });

    const published = await publishAnnouncement(
      { adminId: admin.id, dockId },
      {
        title: formData.get("title"),
        message: formData.get("message"),
        icon: formData.get("icon"),
        dockId: formData.get("dockId"),
        startsAtRaw: formData.get("startsAt"),
        endsAtRaw: formData.get("endsAt"),
      },
    );

    const isScheduledForFuture = published.startsAt.getTime() > now.getTime();
    let notified = true;
    if (!isScheduledForFuture) {
      try {
        const notificationRepo = new PrismaNotificationRepository();
        const notifyServiceAnnouncement = createNotifyServiceAnnouncement({
          repo: notificationRepo,
          clock: fixedClock,
        });
        await notifyServiceAnnouncement({
          title: published.title,
          message: published.message,
          dockName: published.dockName ?? undefined,
        });
      } catch {
        // El aviso ya quedó publicado; solo falló el envío de notificaciones.
        notified = false;
      }
    }

    revalidatePath("/admin/avisos");
    revalidatePath("/pasajero");
    return {
      status: "success",
      message: isScheduledForFuture
        ? "Aviso programado. Se mostrará a los pasajeros cuando inicie su vigencia (sin notificación)."
        : notified
          ? "Aviso publicado correctamente."
          : "Aviso publicado, pero no se pudo notificar a los pasajeros.",
    };
  } catch (error) {
    if (error instanceof DomainError) {
      return { status: "error", message: error.message };
    }
    return { status: "error", message: "No se pudo publicar el aviso." };
  }
}

export async function closeAnnouncementAction(
  _prevState: AnnouncementActionState,
  formData: FormData,
): Promise<AnnouncementActionState> {
  const admin = await assertRole("ADMIN");

  try {
    const { dockId } = await getCurrentStaffPost(admin.id);
    const repo = new PrismaAnnouncementRepository();
    const closeAnnouncement = createCloseAnnouncement({ repo });

    await closeAnnouncement(
      { adminId: admin.id, dockId },
      {
        announcementId: formData.get("announcementId"),
      },
    );

    revalidatePath("/admin/avisos");
    revalidatePath("/pasajero");
    return { status: "success", message: "El aviso se marcó como finalizado." };
  } catch (error) {
    if (error instanceof DomainError) {
      return { status: "error", message: error.message };
    }
    return { status: "error", message: "No se pudo finalizar el aviso." };
  }
}
