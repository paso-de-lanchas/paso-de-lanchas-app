"use server";

import { revalidatePath } from "next/cache";
import { after } from "next/server";
import { z } from "zod";

import { createAddToWaitlist } from "@/application/departures/add-to-waitlist";
import { createCloseBoarding } from "@/application/departures/close-boarding";
import { createConfirmArrival } from "@/application/departures/confirm-arrival";
import {
  createEnqueueDeparture,
  type ScheduleAvailabilityChecker,
} from "@/application/departures/enqueue-departure";
import { createRejectArrival } from "@/application/departures/reject-arrival";
import { createReopenBoarding } from "@/application/departures/reopen-boarding";
import {
  createConfirmQueueExit,
  createRejectQueueExit,
} from "@/application/departures/respond-queue-exit";
import {
  createConfirmSeatRelease,
  createRejectSeatRelease,
} from "@/application/departures/respond-seat-release";
import { createReorderQueue } from "@/application/departures/reorder-queue";
import { createStartNextBoarding } from "@/application/departures/start-next-boarding";
import { createReportIncident } from "@/application/incidents/report-incident";
import { createNotifyPassengers } from "@/application/notifications/notify-passengers";
import { createPushPersonalNotifications } from "@/application/notifications/push-personal-notifications";
import { createCancelServiceChangeRequest } from "@/application/schedule/cancel-service-change-request";
import { createRequestServiceChange } from "@/application/schedule/request-service-change";
import { createRespondServiceChangeRequest } from "@/application/schedule/respond-service-change-request";
import { systemClock } from "@/application/shared/ports";
import { createRejectTripStart } from "@/application/trips/reject-trip-start";
import { createStartTrip } from "@/application/trips/start-trip";
import { assertCanOperateKind } from "@/domain/auth/staff-area";
import {
  buildExtraServiceNotification,
  buildServiceAnnouncementNotification,
  buildServiceResumedNotification,
} from "@/domain/notifications/notification";
import { evaluateServiceOpen } from "@/domain/schedule/service-hours";
import { DomainError } from "@/domain/shared/domain-error";
import { longTextSchema, shortTextSchema, uuidSchema } from "@/domain/shared/validators";
import { prismaAuditLogger } from "@/infrastructure/audit/prisma-audit-logger";
import { prisma } from "@/infrastructure/db/prisma";
import { PrismaDepartureRepository } from "@/infrastructure/departures/prisma-departure-repository";
import { PrismaNotificationRepository } from "@/infrastructure/notifications/prisma-notification-repository";
import { WebPushSender } from "@/infrastructure/notifications/web-push-sender";
import { PrismaScheduleIncidentRepository } from "@/infrastructure/schedule/prisma-schedule-incident-repository";
import { PrismaServiceRequestRepository } from "@/infrastructure/schedule/prisma-service-request-repository";
import { PrismaTripRepository } from "@/infrastructure/trips/prisma-trip-repository";
import { getCurrentStaffPost } from "@/lib/auth/auth";
import { assertRole } from "@/lib/auth/require-role";

import { assertDepartureInArea, assertVesselInArea } from "./area-guard";

export interface OperationActionState {
  ok: boolean;
  message: string;
}

const enqueueSchema = z.object({
  vesselId: uuidSchema(),
  originDockId: uuidSchema(),
  destinationDockId: uuidSchema(),
});

const reorderSchema = z.object({
  dockId: uuidSchema(),
  vesselKind: z.enum(["BOAT", "FERRY"]).optional(),
  orderedDepartureIds: z.array(uuidSchema()).min(1),
});

const closeBoardingSchema = z.object({
  departureId: uuidSchema(),
});

const startNextBoardingSchema = z.object({
  dockId: uuidSchema(),
  vesselKind: z.enum(["BOAT", "FERRY"]),
});

const confirmActionSchema = z.object({
  departureId: uuidSchema(),
});

const rejectActionSchema = z.object({
  departureId: uuidSchema(),
  reason: shortTextSchema({
    min: 3,
    max: 200,
    requiredMessage: "Indica el motivo (entre 3 y 200 caracteres).",
  }),
});

const waitlistSchema = z.object({
  dockId: uuidSchema(),
  passengerId: uuidSchema().optional().nullable(),
  label: shortTextSchema({ min: 1, max: 80 }).optional().nullable(),
});

const requestServiceChangeSchema = z.object({
  kind: z.enum(["SUSPEND", "RESUME", "EXTRA_ON", "EXTRA_OFF"]),
  reason: shortTextSchema({ min: 1, max: 300, requiredMessage: "El motivo es obligatorio." }),
  extraEndsAtTime: z
    .string()
    .regex(/^([01]\d|2[0-3]):([0-5]\d)$/, "Indica una hora de término válida (HH:MM).")
    .optional()
    .nullable(),
});

const cancelServiceChangeSchema = z.object({
  requestId: uuidSchema(),
});

const respondServiceChangeSchema = z.object({
  requestId: uuidSchema(),
  accept: z.boolean(),
  responseReason: shortTextSchema({
    min: 1,
    max: 300,
    requiredMessage: "El motivo es obligatorio.",
  })
    .optional()
    .nullable(),
});

function resolveFutureMexicoTime(hhmm: string, now: Date): Date {
  const [hStr, mStr] = hhmm.split(":");
  const hours = Number(hStr);
  const minutes = Number(mStr);
  const MEXICO_OFFSET_MS = 6 * 60 * 60 * 1000;
  const localNow = new Date(now.getTime() - MEXICO_OFFSET_MS);
  let candidate = new Date(
    Date.UTC(
      localNow.getUTCFullYear(),
      localNow.getUTCMonth(),
      localNow.getUTCDate(),
      hours + 6,
      minutes,
      0,
      0,
    ),
  );
  if (candidate.getTime() <= now.getTime()) {
    candidate = new Date(candidate.getTime() + 24 * 60 * 60 * 1000);
  }
  return candidate;
}

const incidentSchema = z.object({
  vesselId: uuidSchema(),
  departureId: uuidSchema().optional().nullable(),
  type: shortTextSchema({ min: 1, max: 40, requiredMessage: "El tipo es obligatorio." }),
  description: longTextSchema({
    min: 1,
    max: 500,
    requiredMessage: "La descripción es obligatoria.",
  }),
  action: z.enum(["REASSIGN", "REFUND"]),
});

function formatError(err: unknown): string {
  if (err instanceof DomainError) return err.message;
  if (err instanceof z.ZodError) {
    return err.issues[0]?.message ?? "Datos inválidos en la solicitud.";
  }
  return "Ocurrió un error al procesar la operación.";
}

async function getUserDockId(userId: string): Promise<string | null> {
  const row = await prisma.user.findUnique({
    where: { id: userId },
    select: { dockId: true },
  });
  return row?.dockId ?? null;
}

function createDockScheduleChecker(dockId: string): ScheduleAvailabilityChecker {
  const scheduleRepo = new PrismaScheduleIncidentRepository(prisma);
  return {
    async isServiceOpenAt(targetDockId: string, at: Date) {
      const effectiveDockId = targetDockId || dockId;
      const [hours, overrides] = await Promise.all([
        scheduleRepo.listServiceHoursByDock(effectiveDockId),
        scheduleRepo.listActiveOverridesByDock(effectiveDockId, at),
      ]);
      const status = evaluateServiceOpen(hours, overrides, at);
      return { open: status.open, reason: status.reason ?? null };
    },
  };
}

const auditLogger = prismaAuditLogger(prisma);

function revalidateOperationViews() {
  revalidatePath("/admin/operacion");
  revalidatePath("/admin/taquilla");
  revalidatePath("/admin");
}

export async function confirmArrivalAction(
  input: z.infer<typeof confirmActionSchema>,
): Promise<OperationActionState> {
  const user = await assertRole("ADMIN");
  try {
    const parsed = confirmActionSchema.parse(input);
    const post = await getCurrentStaffPost(user.id);
    await assertDepartureInArea(parsed.departureId, post.area);
    const repo = new PrismaDepartureRepository(prisma);
    const scheduleChecker = post.dockId ? createDockScheduleChecker(post.dockId) : undefined;
    const confirmArrival = createConfirmArrival(repo, systemClock, scheduleChecker);
    const result = await confirmArrival({
      departureId: parsed.departureId,
      actor: { userId: user.id, dockId: post.dockId },
    });
    revalidateOperationViews();
    return {
      ok: true,
      message: result.openedBoarding
        ? "Llegada confirmada y abordaje abierto."
        : "Llegada confirmada; la embarcación quedó formada en su fila.",
    };
  } catch (err) {
    return { ok: false, message: formatError(err) };
  }
}

export async function rejectArrivalAction(
  input: z.infer<typeof rejectActionSchema>,
): Promise<OperationActionState> {
  const user = await assertRole("ADMIN");
  try {
    const parsed = rejectActionSchema.parse(input);
    const post = await getCurrentStaffPost(user.id);
    await assertDepartureInArea(parsed.departureId, post.area);
    const repo = new PrismaDepartureRepository(prisma);
    const rejectArrival = createRejectArrival(repo, systemClock);
    await rejectArrival({
      departureId: parsed.departureId,
      reason: parsed.reason,
      actor: { userId: user.id, dockId: post.dockId },
    });
    revalidateOperationViews();
    return { ok: true, message: "Llegada rechazada y retirada de la fila." };
  } catch (err) {
    return { ok: false, message: formatError(err) };
  }
}

export async function confirmTripStartAction(
  input: z.infer<typeof confirmActionSchema>,
): Promise<OperationActionState> {
  const user = await assertRole("ADMIN");
  try {
    const parsed = confirmActionSchema.parse(input);
    const post = await getCurrentStaffPost(user.id);
    await assertDepartureInArea(parsed.departureId, post.area);
    const scheduleChecker = post.dockId ? createDockScheduleChecker(post.dockId) : undefined;
    const startTrip = createStartTrip(
      new PrismaTripRepository(prisma),
      systemClock,
      scheduleChecker,
    );
    await startTrip({
      departureId: parsed.departureId,
      actor: { userId: user.id, role: "ADMIN", dockId: post.dockId },
    });
    revalidateOperationViews();
    return { ok: true, message: "Salida confirmada. El viaje está en tránsito." };
  } catch (err) {
    return { ok: false, message: formatError(err) };
  }
}

export async function rejectTripStartAction(
  input: z.infer<typeof rejectActionSchema>,
): Promise<OperationActionState> {
  const user = await assertRole("ADMIN");
  try {
    const parsed = rejectActionSchema.parse(input);
    const post = await getCurrentStaffPost(user.id);
    await assertDepartureInArea(parsed.departureId, post.area);
    const rejectTripStart = createRejectTripStart(new PrismaTripRepository(prisma));
    await rejectTripStart({
      departureId: parsed.departureId,
      reason: parsed.reason,
      actor: { userId: user.id, dockId: post.dockId },
    });
    revalidateOperationViews();
    return { ok: true, message: "Solicitud de salida rechazada; se avisó al chofer." };
  } catch (err) {
    return { ok: false, message: formatError(err) };
  }
}

export async function confirmSeatReleaseAction(
  input: z.infer<typeof confirmActionSchema>,
): Promise<OperationActionState> {
  const user = await assertRole("ADMIN");
  try {
    const parsed = confirmActionSchema.parse(input);
    const post = await getCurrentStaffPost(user.id);
    await assertDepartureInArea(parsed.departureId, post.area);
    const repo = new PrismaDepartureRepository(prisma);
    const scheduleChecker = post.dockId ? createDockScheduleChecker(post.dockId) : undefined;
    const confirmSeatRelease = createConfirmSeatRelease(repo, systemClock, scheduleChecker);
    const result = await confirmSeatRelease({
      departureId: parsed.departureId,
      actorUserId: user.id,
      actorDockId: post.dockId,
    });
    revalidateOperationViews();
    revalidatePath("/chofer");
    revalidatePath(`/admin/operacion/${parsed.departureId}`);
    return {
      ok: true,
      message:
        result.demoted && result.demotedVesselCode
          ? `Abordaje reabierto; ${result.demotedVesselCode} regresó al primer lugar de la fila.`
          : "Abordaje reabierto por asiento libre.",
    };
  } catch (err) {
    return { ok: false, message: formatError(err) };
  }
}

export async function rejectSeatReleaseAction(
  input: z.infer<typeof rejectActionSchema>,
): Promise<OperationActionState> {
  const user = await assertRole("ADMIN");
  try {
    const parsed = rejectActionSchema.parse(input);
    const post = await getCurrentStaffPost(user.id);
    await assertDepartureInArea(parsed.departureId, post.area);
    const repo = new PrismaDepartureRepository(prisma);
    const rejectSeatRelease = createRejectSeatRelease(repo, systemClock);
    await rejectSeatRelease({
      departureId: parsed.departureId,
      reason: parsed.reason,
      actorUserId: user.id,
      actorDockId: post.dockId,
    });
    revalidateOperationViews();
    revalidatePath("/chofer");
    return { ok: true, message: "Aviso de asiento libre rechazado; se avisó al chofer." };
  } catch (err) {
    return { ok: false, message: formatError(err) };
  }
}

export async function confirmQueueExitAction(
  input: z.infer<typeof confirmActionSchema>,
): Promise<OperationActionState> {
  const user = await assertRole("ADMIN");
  try {
    const parsed = confirmActionSchema.parse(input);
    const post = await getCurrentStaffPost(user.id);
    await assertDepartureInArea(parsed.departureId, post.area);
    const repo = new PrismaDepartureRepository(prisma);
    const confirmQueueExit = createConfirmQueueExit(repo, systemClock);
    const result = await confirmQueueExit({
      departureId: parsed.departureId,
      actorUserId: user.id,
      actorDockId: post.dockId,
      actorDeviceId: post.deviceId,
    });
    if (result.notifications.length > 0) {
      const pushPersonalNotifications = createPushPersonalNotifications({
        push: new WebPushSender(),
        schedule: (task) => after(task),
      });
      await pushPersonalNotifications(result.notifications);
    }
    revalidateOperationViews();
    revalidatePath("/chofer");
    revalidatePath("/pasajero");
    return {
      ok: true,
      message:
        result.refundedBalanceCount > 0
          ? `Salida de la fila confirmada. Se reembolsaron ${result.refundedBalanceCount} ${result.refundedBalanceCount === 1 ? "boleto apartado" : "boletos apartados"} ($${result.totalRefundedBalance} MXN).`
          : "Salida de la fila confirmada.",
    };
  } catch (err) {
    return { ok: false, message: formatError(err) };
  }
}

export async function rejectQueueExitAction(
  input: z.infer<typeof rejectActionSchema>,
): Promise<OperationActionState> {
  const user = await assertRole("ADMIN");
  try {
    const parsed = rejectActionSchema.parse(input);
    const post = await getCurrentStaffPost(user.id);
    await assertDepartureInArea(parsed.departureId, post.area);
    const repo = new PrismaDepartureRepository(prisma);
    const rejectQueueExit = createRejectQueueExit(repo, systemClock);
    await rejectQueueExit({
      departureId: parsed.departureId,
      reason: parsed.reason,
      actorUserId: user.id,
      actorDockId: post.dockId,
    });
    revalidateOperationViews();
    revalidatePath("/chofer");
    return { ok: true, message: "Solicitud de salir de la fila rechazada; se avisó al chofer." };
  } catch (err) {
    return { ok: false, message: formatError(err) };
  }
}

export async function startNextBoardingAction(
  input: z.infer<typeof startNextBoardingSchema>,
): Promise<OperationActionState> {
  const user = await assertRole("ADMIN");
  try {
    const parsed = startNextBoardingSchema.parse(input);
    const post = await getCurrentStaffPost(user.id);
    assertCanOperateKind(post.area, parsed.vesselKind);
    if (!post.dockId || post.dockId !== parsed.dockId) {
      return { ok: false, message: "Solo puedes abrir abordaje en tu muelle asignado." };
    }
    const repo = new PrismaDepartureRepository(prisma);
    const startNext = createStartNextBoarding(
      repo,
      systemClock,
      auditLogger,
      createDockScheduleChecker(parsed.dockId),
    );
    const opened = await startNext(parsed.dockId, parsed.vesselKind, user.id);
    revalidateOperationViews();
    return opened
      ? { ok: true, message: "Abordaje abierto para la siguiente embarcación confirmada." }
      : { ok: false, message: "No hay embarcaciones confirmadas listas para abordar." };
  } catch (err) {
    return { ok: false, message: formatError(err) };
  }
}

export async function enqueueDepartureAction(
  input: z.infer<typeof enqueueSchema>,
): Promise<OperationActionState> {
  const user = await assertRole("ADMIN");
  try {
    const parsed = enqueueSchema.parse(input);
    const post = await getCurrentStaffPost(user.id);
    await assertVesselInArea(parsed.vesselId, post.area);
    const repo = new PrismaDepartureRepository(prisma);
    const enqueue = createEnqueueDeparture(
      repo,
      systemClock,
      auditLogger,
      createDockScheduleChecker(parsed.originDockId),
    );
    await enqueue({
      vesselId: parsed.vesselId,
      originDockId: parsed.originDockId,
      destinationDockId: parsed.destinationDockId,
      actorUserId: user.id,
      actorDockId: post.dockId,
    });
    revalidateOperationViews();
    return { ok: true, message: "Embarcación agregada a la operación." };
  } catch (err) {
    return { ok: false, message: formatError(err) };
  }
}

export async function reorderQueueAction(
  input: z.infer<typeof reorderSchema>,
): Promise<OperationActionState> {
  const user = await assertRole("ADMIN");
  try {
    const parsed = reorderSchema.parse(input);
    const post = await getCurrentStaffPost(user.id);
    if (parsed.vesselKind) {
      assertCanOperateKind(post.area, parsed.vesselKind);
    }
    const effectiveVesselKind = parsed.vesselKind ?? post.area ?? undefined;
    const repo = new PrismaDepartureRepository(prisma);
    const reorder = createReorderQueue(repo, auditLogger);
    await reorder({
      dockId: parsed.dockId,
      vesselKind: effectiveVesselKind,
      orderedDepartureIds: parsed.orderedDepartureIds,
      actorUserId: user.id,
      actorDockId: post.dockId,
    });
    revalidateOperationViews();
    return { ok: true, message: "Orden de la fila actualizado." };
  } catch (err) {
    return { ok: false, message: formatError(err) };
  }
}

export async function closeBoardingAction(
  input: z.infer<typeof closeBoardingSchema>,
): Promise<OperationActionState> {
  const user = await assertRole("ADMIN");
  try {
    const parsed = closeBoardingSchema.parse(input);
    const post = await getCurrentStaffPost(user.id);
    await assertDepartureInArea(parsed.departureId, post.area);
    const repo = new PrismaDepartureRepository(prisma);
    const scheduleChecker = post.dockId ? createDockScheduleChecker(post.dockId) : undefined;
    const closeBoarding = createCloseBoarding(repo, systemClock, auditLogger, scheduleChecker);
    const result = await closeBoarding({
      departureId: parsed.departureId,
      actorUserId: user.id,
      actorDockId: post.dockId,
    });
    revalidateOperationViews();
    return {
      ok: true,
      message: result.nextBoarding
        ? "Abordaje cerrado; la siguiente embarcación de su tipo ya está abordando."
        : "Abordaje cerrado.",
    };
  } catch (err) {
    return { ok: false, message: formatError(err) };
  }
}

export async function reopenBoardingAction(
  departureId: string,
): Promise<{ ok: true; message: string } | { ok: false; message: string }> {
  const user = await assertRole("ADMIN");
  try {
    const parsedId = uuidSchema("El identificador de la salida es inválido.").parse(departureId);
    const post = await getCurrentStaffPost(user.id);
    await assertDepartureInArea(parsedId, post.area);
    const repo = new PrismaDepartureRepository(prisma);
    const scheduleChecker = post.dockId ? createDockScheduleChecker(post.dockId) : undefined;
    const reopenBoarding = createReopenBoarding(repo, systemClock, scheduleChecker);
    const result = await reopenBoarding({
      departureId: parsedId,
      actorUserId: user.id,
      actorDockId: post.dockId,
    });
    revalidateOperationViews();
    revalidatePath(`/admin/operacion/${parsedId}`);
    return {
      ok: true,
      message:
        result.demoted && result.demotedVesselCode
          ? `Abordaje reabierto; ${result.demotedVesselCode} regresó al primer lugar de la fila.`
          : "Abordaje reabierto.",
    };
  } catch (err) {
    return { ok: false, message: formatError(err) };
  }
}

export async function addToWaitlistAction(
  input: z.infer<typeof waitlistSchema>,
): Promise<OperationActionState> {
  const user = await assertRole("ADMIN");
  try {
    const parsed = waitlistSchema.parse(input);
    const actorDockId = await getUserDockId(user.id);
    const repo = new PrismaDepartureRepository(prisma);
    const addWaitlist = createAddToWaitlist(repo, systemClock, auditLogger);
    await addWaitlist({
      dockId: parsed.dockId,
      passengerId: parsed.passengerId ?? null,
      label: parsed.label ?? null,
      actorUserId: user.id,
      actorDockId,
    });
    revalidateOperationViews();
    return { ok: true, message: "Registro agregado a la lista de espera." };
  } catch (err) {
    return { ok: false, message: formatError(err) };
  }
}

export async function requestServiceChangeAction(
  input: z.infer<typeof requestServiceChangeSchema>,
): Promise<OperationActionState> {
  const user = await assertRole("ADMIN");
  try {
    const parsed = requestServiceChangeSchema.parse(input);
    const post = await getCurrentStaffPost(user.id);
    const now = systemClock.now();
    const extraEndsAt =
      parsed.kind === "EXTRA_ON" && parsed.extraEndsAtTime
        ? resolveFutureMexicoTime(parsed.extraEndsAtTime, now)
        : null;

    const repo = new PrismaServiceRequestRepository(prisma);
    const requestChange = createRequestServiceChange(repo, { now: () => now });
    await requestChange({
      kind: parsed.kind,
      reason: parsed.reason,
      extraEndsAt,
      actorUserId: user.id,
      actorDockId: post.dockId,
    });
    revalidateOperationViews();
    revalidatePath("/superadmin/avisos");
    return {
      ok: true,
      message: "Solicitud enviada al otro muelle. Se aplicará a ambos muelles cuando la acepten.",
    };
  } catch (err) {
    return { ok: false, message: formatError(err) };
  }
}

export async function cancelServiceChangeRequestAction(
  input: z.infer<typeof cancelServiceChangeSchema>,
): Promise<OperationActionState> {
  const user = await assertRole("ADMIN");
  try {
    const parsed = cancelServiceChangeSchema.parse(input);
    const post = await getCurrentStaffPost(user.id);
    const repo = new PrismaServiceRequestRepository(prisma);
    const cancelRequest = createCancelServiceChangeRequest(repo, systemClock);
    await cancelRequest({
      requestId: parsed.requestId,
      actorUserId: user.id,
      actorDockId: post.dockId,
    });
    revalidateOperationViews();
    return { ok: true, message: "Solicitud retirada." };
  } catch (err) {
    return { ok: false, message: formatError(err) };
  }
}

export async function respondServiceChangeRequestAction(
  input: z.infer<typeof respondServiceChangeSchema>,
): Promise<OperationActionState> {
  const user = await assertRole("ADMIN");
  try {
    const parsed = respondServiceChangeSchema.parse(input);
    const post = await getCurrentStaffPost(user.id);
    const repo = new PrismaServiceRequestRepository(prisma);
    const respondRequest = createRespondServiceChangeRequest(repo, systemClock);
    const result = await respondRequest({
      requestId: parsed.requestId,
      accept: parsed.accept,
      responseReason: parsed.responseReason ?? null,
      actorUserId: user.id,
      actorDockId: post.dockId,
    });

    if (parsed.accept) {
      try {
        const notifyPassengers = createNotifyPassengers({
          repo: new PrismaNotificationRepository(),
          push: new WebPushSender(),
          clock: systemClock,
          schedulePush: (task) => after(task),
        });
        const req = result.request;
        if (req.kind === "SUSPEND") {
          await notifyPassengers(
            buildServiceAnnouncementNotification({
              title: "Suspensión en ambos muelles",
              message: req.reason,
              suspended: true,
            }),
            { url: "/pasajero/notificaciones", urgency: "high" },
          );
        } else if (req.kind === "RESUME") {
          await notifyPassengers(buildServiceResumedNotification({ reason: req.reason }), {
            url: "/pasajero/notificaciones",
          });
        } else if (req.kind === "EXTRA_ON") {
          await notifyPassengers(
            buildExtraServiceNotification({
              enabled: true,
              reason: req.reason,
              endsAt: req.extraEndsAt,
            }),
            { url: "/pasajero/notificaciones" },
          );
        } else if (req.kind === "EXTRA_OFF") {
          await notifyPassengers(
            buildExtraServiceNotification({
              enabled: false,
              reason: req.reason,
            }),
            { url: "/pasajero/notificaciones" },
          );
        }
      } catch {
        console.error("[operacion] No se pudo notificar a pasajeros tras aceptar solicitud.");
      }
    }

    revalidateOperationViews();
    revalidatePath("/pasajero");
    revalidatePath("/superadmin/avisos");
    return {
      ok: true,
      message: parsed.accept
        ? "Solicitud aceptada. El cambio se aplicó a ambos muelles."
        : "Solicitud rechazada; se avisó al otro muelle.",
    };
  } catch (err) {
    return { ok: false, message: formatError(err) };
  }
}

export async function reportIncidentAction(
  input: z.infer<typeof incidentSchema>,
): Promise<OperationActionState> {
  const user = await assertRole("ADMIN");
  try {
    const parsed = incidentSchema.parse(input);
    const post = await getCurrentStaffPost(user.id);
    await assertVesselInArea(parsed.vesselId, post.area);
    if (parsed.departureId) {
      await assertDepartureInArea(parsed.departureId, post.area);
    }
    const repo = new PrismaScheduleIncidentRepository(prisma);
    const report = createReportIncident(repo, systemClock);
    const res = await report({
      vesselId: parsed.vesselId,
      departureId: parsed.departureId || null,
      type: parsed.type,
      description: parsed.description,
      action: parsed.action,
      actorUserId: user.id,
      actorDockId: post.dockId,
      actorDeviceId: post.deviceId,
    });
    if (res.notifications.length > 0) {
      const pushPersonalNotifications = createPushPersonalNotifications({
        push: new WebPushSender(),
        schedule: (task) => after(task),
      });
      await pushPersonalNotifications(res.notifications);
    }
    revalidateOperationViews();
    return {
      ok: true,
      message:
        parsed.action === "REASSIGN"
          ? `Incidente registrado. Abordajes reasignados a lista de espera prioritaria: ${res.reassignedCount}.`
          : `Incidente registrado. Reembolsos a monedero: ${res.refundedBalanceCount} ($${res.totalRefundedBalance} MXN), efectivo en caja: ${res.cashRefundsReadyCount}.`,
    };
  } catch (err) {
    return { ok: false, message: formatError(err) };
  }
}
