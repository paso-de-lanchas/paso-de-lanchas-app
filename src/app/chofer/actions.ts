"use server";

import { revalidatePath } from "next/cache";

import { createDeclareDriverDock } from "@/application/departures/declare-driver-dock";
import type { ScheduleAvailabilityChecker } from "@/application/departures/enqueue-departure";
import { systemClock } from "@/application/shared/ports";
import { createCancelTripStartRequest } from "@/application/trips/cancel-trip-start-request";
import { createReleaseVessel } from "@/application/trips/release-vessel";
import {
  createCancelQueueExitRequest,
  createRequestQueueExit,
} from "@/application/trips/request-queue-exit";
import {
  createCancelSeatReleaseRequest,
  createRequestSeatRelease,
} from "@/application/trips/request-seat-release";
import { createRequestTripStart } from "@/application/trips/request-trip-start";
import { createUseVessel } from "@/application/trips/use-vessel";
import type { DepartureStatus } from "@/domain/departures/departure-state";
import { evaluateServiceOpen } from "@/domain/schedule/service-hours";
import { DomainError } from "@/domain/shared/domain-error";
import { uuidSchema } from "@/domain/shared/validators";
import { elapsedSeconds } from "@/domain/trips/trip-rules";
import { prisma } from "@/infrastructure/db/prisma";
import { PrismaDepartureRepository } from "@/infrastructure/departures/prisma-departure-repository";
import { PrismaScheduleIncidentRepository } from "@/infrastructure/schedule/prisma-schedule-incident-repository";
import { composeFinishTrip } from "@/infrastructure/trips/compose-finish-trip";
import { PrismaDriverVesselUsageRepository } from "@/infrastructure/trips/prisma-driver-vessel-usage-repository";
import { PrismaTripRepository } from "@/infrastructure/trips/prisma-trip-repository";
import { assertRole } from "@/lib/auth/require-role";

export type TripActionResult = { ok: true; message?: string } | { ok: false; message: string };

export interface FinishedTripSummary {
  vesselName: string;
  vesselCode: string;
  occupiedSeats: number;
  durationSeconds: number;
  originDockName: string;
  destinationDockName: string;
  returnOriginDockName: string;
  returnDestinationDockName: string;
  returnStatus: DepartureStatus;
  returnQueuePosition: number | null;
}

export type FinishTripActionResult =
  { ok: true; summary: FinishedTripSummary } | { ok: false; message: string };

function createScheduleChecker(): ScheduleAvailabilityChecker {
  const scheduleRepo = new PrismaScheduleIncidentRepository(prisma);
  return {
    async isServiceOpenAt(dockId: string, at: Date) {
      const [hours, overrides] = await Promise.all([
        scheduleRepo.listServiceHoursByDock(dockId),
        scheduleRepo.listActiveOverridesByDock(dockId, at),
      ]);
      const status = evaluateServiceOpen(hours, overrides, at);
      return { open: status.open, reason: status.reason ?? null };
    },
  };
}

/** El chofer elige con qué embarcación trabaja ("Usar esta embarcación"). */
export async function takeVesselAction(vesselId: string): Promise<TripActionResult> {
  const user = await assertRole("DRIVER");
  const parsedVessel = uuidSchema("Embarcación no válida.").safeParse(vesselId);
  if (!parsedVessel.success) {
    return { ok: false, message: "Embarcación no válida." };
  }
  try {
    const takeVessel = createUseVessel(new PrismaDriverVesselUsageRepository(prisma), systemClock);
    await takeVessel({ driverId: user.id, vesselId: parsedVessel.data });
    revalidatePath("/chofer");
    revalidatePath("/admin/operacion");
    revalidatePath("/admin");
    revalidatePath("/superadmin/flota");
    revalidatePath("/superadmin/choferes");
    return { ok: true, message: "Embarcación seleccionada en uso." };
  } catch (error) {
    if (error instanceof DomainError) return { ok: false, message: error.message };
    throw error;
  }
}

/** El chofer deja de usar su embarcación actual ("Dejar de usar"). */
export async function releaseVesselAction(): Promise<TripActionResult> {
  const user = await assertRole("DRIVER");
  try {
    const releaseVessel = createReleaseVessel(
      new PrismaDriverVesselUsageRepository(prisma),
      systemClock,
    );
    await releaseVessel({ driverId: user.id });
    revalidatePath("/chofer");
    revalidatePath("/admin/operacion");
    revalidatePath("/admin");
    revalidatePath("/superadmin/flota");
    revalidatePath("/superadmin/choferes");
    return { ok: true, message: "Dejaste de usar la embarcación." };
  } catch (error) {
    if (error instanceof DomainError) return { ok: false, message: error.message };
    throw error;
  }
}

/** El chofer declara en qué muelle está con su embarcación (o cambia de muelle en vuelta vacía). */
export async function declareDockAction(
  vesselId: string,
  dockId: string,
): Promise<TripActionResult> {
  const user = await assertRole("DRIVER");
  const parsedVessel = uuidSchema("Embarcación no válida.").safeParse(vesselId);
  const parsedDock = uuidSchema("Muelle no válido.").safeParse(dockId);
  if (!parsedVessel.success || !parsedDock.success) {
    return { ok: false, message: "Los datos para declarar tu muelle no son válidos." };
  }
  try {
    const declareDock = createDeclareDriverDock(new PrismaDepartureRepository(prisma), systemClock);
    await declareDock({
      driverId: user.id,
      vesselId: parsedVessel.data,
      dockId: parsedDock.data,
    });
    revalidatePath("/chofer");
    revalidatePath("/admin/operacion");
    revalidatePath("/admin");
    return { ok: true, message: "Muelle registrado. Esperando confirmación del administrador." };
  } catch (error) {
    if (error instanceof DomainError) return { ok: false, message: error.message };
    throw error;
  }
}

/** El chofer solicita permiso al administrador del muelle para iniciar el viaje. */
export async function requestTripStartAction(departureId: string): Promise<TripActionResult> {
  const user = await assertRole("DRIVER");
  const parsedId = uuidSchema("El identificador de la salida no es válido.").safeParse(departureId);
  if (!parsedId.success) {
    return { ok: false, message: parsedId.error.issues[0]?.message ?? "Salida no válida." };
  }
  try {
    const requestStart = createRequestTripStart(
      new PrismaTripRepository(prisma),
      systemClock,
      createScheduleChecker(),
    );
    await requestStart({ departureId: parsedId.data, driverId: user.id });
    revalidatePath("/chofer");
    revalidatePath("/admin/operacion");
    revalidatePath("/admin");
    return { ok: true, message: "Solicitud enviada al administrador del muelle." };
  } catch (error) {
    if (error instanceof DomainError) return { ok: false, message: error.message };
    throw error;
  }
}

/** El chofer cancela su solicitud de salida antes de que el admin la confirme. */
export async function cancelTripStartRequestAction(departureId: string): Promise<TripActionResult> {
  const user = await assertRole("DRIVER");
  const parsedId = uuidSchema("El identificador de la salida no es válido.").safeParse(departureId);
  if (!parsedId.success) {
    return { ok: false, message: parsedId.error.issues[0]?.message ?? "Salida no válida." };
  }
  try {
    const cancelRequest = createCancelTripStartRequest(new PrismaTripRepository(prisma));
    await cancelRequest({ departureId: parsedId.data, driverId: user.id });
    revalidatePath("/chofer");
    revalidatePath("/admin/operacion");
    revalidatePath("/admin");
    return { ok: true, message: "Solicitud de salida cancelada." };
  } catch (error) {
    if (error instanceof DomainError) return { ok: false, message: error.message };
    throw error;
  }
}

/** El chofer avisa al administrador que hay lugares libres con el abordaje cerrado (solo lanchas). */
export async function requestSeatReleaseAction(departureId: string): Promise<TripActionResult> {
  const user = await assertRole("DRIVER");
  const parsedId = uuidSchema("El identificador de la salida no es válido.").safeParse(departureId);
  if (!parsedId.success) {
    return { ok: false, message: parsedId.error.issues[0]?.message ?? "Salida no válida." };
  }
  try {
    const requestSeatRelease = createRequestSeatRelease(
      new PrismaTripRepository(prisma),
      systemClock,
    );
    await requestSeatRelease({ departureId: parsedId.data, driverId: user.id });
    revalidatePath("/chofer");
    revalidatePath("/admin/operacion");
    revalidatePath("/admin");
    return { ok: true, message: "Aviso de asiento libre enviado al administrador." };
  } catch (error) {
    if (error instanceof DomainError) return { ok: false, message: error.message };
    throw error;
  }
}

/** El chofer retira su aviso de asiento libre pendiente. */
export async function cancelSeatReleaseRequestAction(
  departureId: string,
): Promise<TripActionResult> {
  const user = await assertRole("DRIVER");
  const parsedId = uuidSchema("El identificador de la salida no es válido.").safeParse(departureId);
  if (!parsedId.success) {
    return { ok: false, message: parsedId.error.issues[0]?.message ?? "Salida no válida." };
  }
  try {
    const cancelSeatRelease = createCancelSeatReleaseRequest(new PrismaTripRepository(prisma));
    await cancelSeatRelease({ departureId: parsedId.data, driverId: user.id });
    revalidatePath("/chofer");
    revalidatePath("/admin/operacion");
    revalidatePath("/admin");
    return { ok: true, message: "Aviso de asiento libre retirado." };
  } catch (error) {
    if (error instanceof DomainError) return { ok: false, message: error.message };
    throw error;
  }
}

/** El chofer solicita permiso al administrador del muelle para salir de una fila confirmada. */
export async function requestQueueExitAction(departureId: string): Promise<TripActionResult> {
  const user = await assertRole("DRIVER");
  const parsedId = uuidSchema("El identificador de la salida no es válido.").safeParse(departureId);
  if (!parsedId.success) {
    return { ok: false, message: parsedId.error.issues[0]?.message ?? "Salida no válida." };
  }
  try {
    const requestQueueExit = createRequestQueueExit(new PrismaTripRepository(prisma), systemClock);
    await requestQueueExit({ departureId: parsedId.data, driverId: user.id });
    revalidatePath("/chofer");
    revalidatePath("/admin/operacion");
    revalidatePath("/admin");
    return { ok: true, message: "Solicitud para salir de la fila enviada al administrador." };
  } catch (error) {
    if (error instanceof DomainError) return { ok: false, message: error.message };
    throw error;
  }
}

/** El chofer cancela su solicitud pendiente para salir de la fila. */
export async function cancelQueueExitRequestAction(departureId: string): Promise<TripActionResult> {
  const user = await assertRole("DRIVER");
  const parsedId = uuidSchema("El identificador de la salida no es válido.").safeParse(departureId);
  if (!parsedId.success) {
    return { ok: false, message: parsedId.error.issues[0]?.message ?? "Salida no válida." };
  }
  try {
    const cancelQueueExit = createCancelQueueExitRequest(new PrismaTripRepository(prisma));
    await cancelQueueExit({ departureId: parsedId.data, driverId: user.id });
    revalidatePath("/chofer");
    revalidatePath("/admin/operacion");
    revalidatePath("/admin");
    return { ok: true, message: "Solicitud para salir de la fila cancelada." };
  } catch (error) {
    if (error instanceof DomainError) return { ok: false, message: error.message };
    throw error;
  }
}

export async function finishTripAction(departureId: string): Promise<FinishTripActionResult> {
  const user = await assertRole("DRIVER");
  const parsedId = uuidSchema("El identificador de la salida no es válido.").safeParse(departureId);
  if (!parsedId.success) {
    return { ok: false, message: parsedId.error.issues[0]?.message ?? "Salida no válida." };
  }
  try {
    const finished = await composeFinishTrip()({
      departureId: parsedId.data,
      actor: { userId: user.id, role: "DRIVER" },
    });

    const [finishedDep, returnDep] = await Promise.all([
      prisma.departure.findUnique({
        where: { id: finished.finishedDepartureId },
        select: {
          occupiedSeats: true,
          departedAt: true,
          arrivedAt: true,
          vessel: { select: { name: true, code: true } },
          originDock: { select: { name: true } },
          destinationDock: { select: { name: true } },
        },
      }),
      prisma.departure.findUnique({
        where: { id: finished.returnDepartureId },
        select: {
          status: true,
          queuePosition: true,
          originDock: { select: { name: true } },
          destinationDock: { select: { name: true } },
        },
      }),
    ]);

    const now = systemClock.now();
    const arrivedAt = finishedDep?.arrivedAt ?? now;
    const departedAt = finishedDep?.departedAt ?? arrivedAt;
    const originName = finishedDep?.originDock.name ?? "";
    const destName = finishedDep?.destinationDock.name ?? "";

    revalidatePath("/chofer");
    revalidatePath("/admin/operacion");
    revalidatePath("/admin");

    return {
      ok: true,
      summary: {
        vesselName: finishedDep?.vessel.name ?? "Embarcación",
        vesselCode: finishedDep?.vessel.code ?? "",
        occupiedSeats: finishedDep?.occupiedSeats ?? 0,
        durationSeconds: elapsedSeconds(departedAt, arrivedAt),
        originDockName: originName,
        destinationDockName: destName,
        returnOriginDockName: returnDep?.originDock.name ?? destName,
        returnDestinationDockName: returnDep?.destinationDock.name ?? originName,
        returnStatus: (returnDep?.status as DepartureStatus | undefined) ?? "QUEUED",
        returnQueuePosition: returnDep?.queuePosition ?? finished.returnQueuePosition,
      },
    };
  } catch (error) {
    if (error instanceof DomainError) return { ok: false, message: error.message };
    throw error;
  }
}
