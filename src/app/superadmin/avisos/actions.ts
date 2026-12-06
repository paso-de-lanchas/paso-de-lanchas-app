"use server";

import { revalidatePath } from "next/cache";

import { createCloseAnnouncement } from "@/application/announcements/close-announcement";
import { createPublishAnnouncement } from "@/application/announcements/publish-announcement";
import { createNotifyServiceAnnouncement } from "@/application/notifications/notify-service-announcement";
import { createSetExtraService } from "@/application/schedule/set-extra-service";
import { createSetServiceSuspension } from "@/application/schedule/set-service-suspension";
import { createUpdateServiceHours } from "@/application/schedule/update-service-hours";
import { systemClock } from "@/application/shared/ports";
import { DomainError } from "@/domain/shared/domain-error";
import { PrismaAnnouncementRepository } from "@/infrastructure/announcements/prisma-announcement-repository";
import { prismaAuditLogger } from "@/infrastructure/audit/prisma-audit-logger";
import { prisma } from "@/infrastructure/db/prisma";
import { PrismaNotificationRepository } from "@/infrastructure/notifications/prisma-notification-repository";
import { PrismaScheduleIncidentRepository } from "@/infrastructure/schedule/prisma-schedule-incident-repository";
import { assertRole } from "@/lib/auth/require-role";

export interface AnnouncementActionState {
  status: "idle" | "success" | "error";
  message?: string;
}

async function resolveDockLabel(dockId: string): Promise<string> {
  const dock = await prisma.dock.findUnique({
    where: { id: dockId },
    select: { name: true },
  });
  return dock ? `Muelle ${dock.name}` : "el muelle seleccionado";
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

    const dockLabel = await resolveDockLabel(dockId);
    revalidatePath("/superadmin/avisos");
    revalidatePath("/admin/operacion");
    revalidatePath("/pasajero");
    return {
      status: "success",
      message: `Horario semanal de ${dockLabel} guardado correctamente.`,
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
    const dockId = String(formData.get("dockId") ?? "").trim();
    const suspended = String(formData.get("suspended") ?? "") === "true";
    const reason = String(formData.get("reason") ?? "").trim();

    const repo = new PrismaScheduleIncidentRepository(prisma);
    await createSetServiceSuspension(
      repo,
      systemClock,
      prismaAuditLogger(prisma),
    )({
      dockId,
      suspended,
      reason,
      actorUserId: superadmin.id,
      actorDockId: null,
      actorRole: "SUPERADMIN",
    });

    const dockLabel = await resolveDockLabel(dockId);
    revalidatePath("/superadmin/avisos");
    revalidatePath("/admin/operacion");
    revalidatePath("/pasajero");
    return {
      status: "success",
      message: suspended
        ? `Servicio suspendido en ${dockLabel}. Se bloquean abordajes y se avisa a los pasajeros.`
        : `Servicio reanudado en ${dockLabel}.`,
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
    const dockId = String(formData.get("dockId") ?? "").trim();
    const enabled = String(formData.get("enabled") ?? "") === "true";
    const reason = String(formData.get("reason") ?? "").trim();

    const repo = new PrismaScheduleIncidentRepository(prisma);
    await createSetExtraService(
      repo,
      systemClock,
      prismaAuditLogger(prisma),
    )({
      dockId,
      enabled,
      reason,
      actorUserId: superadmin.id,
      actorDockId: null,
      actorRole: "SUPERADMIN",
    });

    const dockLabel = await resolveDockLabel(dockId);
    revalidatePath("/superadmin/avisos");
    revalidatePath("/admin/operacion");
    revalidatePath("/pasajero");
    return {
      status: "success",
      message: enabled
        ? `Servicio extraordinario habilitado en ${dockLabel}.`
        : `Servicio extraordinario desactivado en ${dockLabel}.`,
    };
  } catch (error) {
    if (error instanceof DomainError) {
      return { status: "error", message: error.message };
    }
    return { status: "error", message: "No se pudo actualizar el servicio extraordinario." };
  }
}
