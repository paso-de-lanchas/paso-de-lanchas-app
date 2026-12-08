"use server";

import { revalidatePath } from "next/cache";
import { after } from "next/server";

import { createCloseAnnouncement } from "@/application/announcements/close-announcement";
import { createPublishAnnouncement } from "@/application/announcements/publish-announcement";
import { createNotifyPassengers } from "@/application/notifications/notify-passengers";
import { createApplyGlobalServiceChange } from "@/application/schedule/apply-global-service-change";
import { createUpdateServiceHours } from "@/application/schedule/update-service-hours";
import { systemClock } from "@/application/shared/ports";
import {
  buildExtraServiceNotification,
  buildScheduleChangedNotification,
  buildServiceAnnouncementNotification,
  buildServiceResumedNotification,
} from "@/domain/notifications/notification";
import { DomainError } from "@/domain/shared/domain-error";
import { PrismaAnnouncementRepository } from "@/infrastructure/announcements/prisma-announcement-repository";
import { prisma } from "@/infrastructure/db/prisma";
import { PrismaNotificationRepository } from "@/infrastructure/notifications/prisma-notification-repository";
import { WebPushSender } from "@/infrastructure/notifications/web-push-sender";
import { PrismaScheduleIncidentRepository } from "@/infrastructure/schedule/prisma-schedule-incident-repository";
import { PrismaServiceRequestRepository } from "@/infrastructure/schedule/prisma-service-request-repository";
import { assertRole } from "@/lib/auth/require-role";

export interface AnnouncementActionState {
  status: "idle" | "success" | "error";
  message?: string;
}

async function resolveDockInfo(dockId: string): Promise<{ name: string; label: string }> {
  const dock = await prisma.dock.findUnique({
    where: { id: dockId },
    select: { name: true },
  });
  return dock
    ? { name: dock.name, label: `Muelle ${dock.name}` }
    : { name: "el muelle", label: "el muelle seleccionado" };
}

function buildPassengerNotifier(clock = systemClock) {
  return createNotifyPassengers({
    repo: new PrismaNotificationRepository(),
    push: new WebPushSender(),
    clock,
    schedulePush: (task) => after(task),
  });
}

export async function publishAnnouncementAction(
  _prevState: AnnouncementActionState,
  formData: FormData,
): Promise<AnnouncementActionState> {
  const superadmin = await assertRole("SUPERADMIN");

  try {
    const now = systemClock.now();
    const fixedClock = { now: () => now };
    const repo = new PrismaAnnouncementRepository();
    const publishAnnouncement = createPublishAnnouncement({ repo, clock: fixedClock });

    const published = await publishAnnouncement(
      { adminId: superadmin.id, dockId: null, actorRole: "SUPERADMIN" },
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
        const notifyPassengers = buildPassengerNotifier(fixedClock);
        const draft = buildServiceAnnouncementNotification({
          title: published.title,
          message: published.message,
          dockName: published.dockName ?? undefined,
        });
        await notifyPassengers(draft, { url: "/pasajero/notificaciones" });
      } catch {
        // El aviso ya quedó publicado; solo falló el envío de notificaciones.
        notified = false;
      }
    }

    revalidatePath("/superadmin/avisos");
    revalidatePath("/admin/operacion");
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
  const superadmin = await assertRole("SUPERADMIN");

  try {
    const repo = new PrismaAnnouncementRepository();
    const closeAnnouncement = createCloseAnnouncement({ repo });

    await closeAnnouncement(
      { adminId: superadmin.id, dockId: null, actorRole: "SUPERADMIN" },
      {
        announcementId: formData.get("announcementId"),
      },
    );

    revalidatePath("/superadmin/avisos");
    revalidatePath("/admin/operacion");
    revalidatePath("/pasajero");
    return { status: "success", message: "El aviso se marcó como finalizado." };
  } catch (error) {
    if (error instanceof DomainError) {
      return { status: "error", message: error.message };
    }
    return { status: "error", message: "No se pudo finalizar el aviso." };
  }
}

export async function updateServiceHoursAction(
  _prevState: AnnouncementActionState,
  formData: FormData,
): Promise<AnnouncementActionState> {
  const superadmin = await assertRole("SUPERADMIN");
  try {
    const dockId = String(formData.get("dockId") ?? "").trim();
    const hours = [0, 1, 2, 3, 4, 5, 6].map((weekday) => ({
      weekday,
      opensAt: String(formData.get(`opensAt_${weekday}`) ?? "").trim(),
      closesAt: String(formData.get(`closesAt_${weekday}`) ?? "").trim(),
    }));

    const repo = new PrismaScheduleIncidentRepository(prisma);
    await createUpdateServiceHours(repo)({
      dockId,
      actorUserId: superadmin.id,
      actorDockId: null,
      actorRole: "SUPERADMIN",
      hours,
    });

    const dockInfo = await resolveDockInfo(dockId);

    try {
      const notifyPassengers = buildPassengerNotifier();
      const draft = buildScheduleChangedNotification({
        dockName: dockInfo.name,
        hours,
      });
      await notifyPassengers(draft, { url: "/pasajero/notificaciones" });
    } catch {
      console.error("[avisos] No se pudo notificar a pasajeros tras actualizar horario.");
    }

    revalidatePath("/superadmin/avisos");
    revalidatePath("/admin/operacion");
    revalidatePath("/pasajero");
    return {
      status: "success",
      message: `Horario semanal de ${dockInfo.label} guardado correctamente.`,
    };
  } catch (error) {
    if (error instanceof DomainError) {
      return { status: "error", message: error.message };
    }
    return { status: "error", message: "No se pudo guardar el horario de servicio." };
  }
}

export async function toggleServiceSuspensionAction(
  _prevState: AnnouncementActionState,
  formData: FormData,
): Promise<AnnouncementActionState> {
  const superadmin = await assertRole("SUPERADMIN");
  try {
    const suspended = String(formData.get("suspended") ?? "") === "true";
    const reason = String(formData.get("reason") ?? "").trim();

    const repo = new PrismaServiceRequestRepository(prisma);
    await createApplyGlobalServiceChange(
      repo,
      systemClock,
    )({
      kind: suspended ? "SUSPEND" : "RESUME",
      reason,
      actorUserId: superadmin.id,
      actorRole: "SUPERADMIN",
    });

    try {
      const notifyPassengers = buildPassengerNotifier();
      const draft = suspended
        ? buildServiceAnnouncementNotification({
            title: "Suspensión en ambos muelles",
            message: reason || "El servicio se encuentra suspendido temporalmente.",
            suspended: true,
          })
        : buildServiceResumedNotification({ reason });
      await notifyPassengers(draft, {
        url: "/pasajero/notificaciones",
        urgency: suspended ? "high" : "normal",
      });
    } catch {
      console.error("[avisos] No se pudo notificar a pasajeros tras cambio de suspensión.");
    }

    revalidatePath("/superadmin/avisos");
    revalidatePath("/admin/operacion");
    revalidatePath("/admin");
    revalidatePath("/pasajero");
    return {
      status: "success",
      message: suspended
        ? "Servicio suspendido en ambos muelles. Se bloquean abordajes y se avisa a los pasajeros."
        : "Servicio reanudado en ambos muelles.",
    };
  } catch (error) {
    if (error instanceof DomainError) {
      return { status: "error", message: error.message };
    }
    return { status: "error", message: "No se pudo actualizar la suspensión del servicio." };
  }
}

export async function toggleExtraServiceAction(
  _prevState: AnnouncementActionState,
  formData: FormData,
): Promise<AnnouncementActionState> {
  const superadmin = await assertRole("SUPERADMIN");
  try {
    const enabled = String(formData.get("enabled") ?? "") === "true";
    const reason = String(formData.get("reason") ?? "").trim();

    const repo = new PrismaServiceRequestRepository(prisma);
    await createApplyGlobalServiceChange(
      repo,
      systemClock,
    )({
      kind: enabled ? "EXTRA_ON" : "EXTRA_OFF",
      reason,
      actorUserId: superadmin.id,
      actorRole: "SUPERADMIN",
    });

    try {
      const notifyPassengers = buildPassengerNotifier();
      const draft = buildExtraServiceNotification({
        enabled,
        reason,
      });
      await notifyPassengers(draft, {
        url: "/pasajero/notificaciones",
        sendPush: enabled,
      });
    } catch {
      console.error("[avisos] No se pudo notificar a pasajeros tras servicio extraordinario.");
    }

    revalidatePath("/superadmin/avisos");
    revalidatePath("/admin/operacion");
    revalidatePath("/admin");
    revalidatePath("/pasajero");
    return {
      status: "success",
      message: enabled
        ? "Servicio extraordinario habilitado en ambos muelles."
        : "Servicio extraordinario desactivado en ambos muelles.",
    };
  } catch (error) {
    if (error instanceof DomainError) {
      return { status: "error", message: error.message };
    }
    return { status: "error", message: "No se pudo actualizar el servicio extraordinario." };
  }
}
