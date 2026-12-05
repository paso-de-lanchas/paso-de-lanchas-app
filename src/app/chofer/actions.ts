"use server";

import { systemClock } from "@/application/shared/ports";
import { createStartTrip } from "@/application/trips/start-trip";
import type { DepartureStatus } from "@/domain/departures/departure-state";
import { DomainError } from "@/domain/shared/domain-error";
import { uuidSchema } from "@/domain/shared/validators";
import { elapsedSeconds } from "@/domain/trips/trip-rules";
import { prisma } from "@/infrastructure/db/prisma";
import { composeFinishTrip } from "@/infrastructure/trips/compose-finish-trip";
import { PrismaTripRepository } from "@/infrastructure/trips/prisma-trip-repository";
import { assertRole } from "@/lib/auth/require-role";

export type TripActionResult = { ok: true } | { ok: false; message: string };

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

export async function startTripAction(departureId: string): Promise<TripActionResult> {
  // El chofer sale SIEMPRE de la sesión, nunca del formulario.
  const user = await assertRole("DRIVER");
  const parsedId = uuidSchema("El identificador de la salida no es válido.").safeParse(departureId);
  if (!parsedId.success) {
    return { ok: false, message: parsedId.error.issues[0]?.message ?? "Salida no válida." };
  }
  try {
    const startTrip = createStartTrip(new PrismaTripRepository(prisma), systemClock);
    await startTrip({ departureId: parsedId.data, actor: { userId: user.id, role: "DRIVER" } });
    return { ok: true };
  } catch (error) {
    // Los errores de negocio se muestran al chofer; los demás son un 500 real.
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
