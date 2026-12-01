"use server";

import { systemClock } from "@/application/shared/ports";
import { createStartTrip } from "@/application/trips/start-trip";
import { DomainError } from "@/domain/shared/domain-error";
import { prisma } from "@/infrastructure/db/prisma";
import { PrismaTripRepository } from "@/infrastructure/trips/prisma-trip-repository";
import { assertRole } from "@/lib/auth/require-role";
import { composeFinishTrip } from "@/infrastructure/trips/compose-finish-trip";

export type TripActionResult = { ok: true } | { ok: false; message: string };

export async function startTripAction(departureId: string): Promise<TripActionResult> {
  // El chofer sale SIEMPRE de la sesión, nunca del formulario.
  const user = await assertRole("DRIVER");
  try {
    const startTrip = createStartTrip(new PrismaTripRepository(prisma), systemClock);
    await startTrip({ departureId, actor: { userId: user.id, role: "DRIVER" } });
    return { ok: true };
  } catch (error) {
    // Los errores de negocio se muestran al chofer; los demás son un 500 real.
    if (error instanceof DomainError) return { ok: false, message: error.message };
    throw error;
  }
}

export async function finishTripAction(departureId: string): Promise<TripActionResult> {
  const user = await assertRole("DRIVER");
  try {
    await composeFinishTrip()({ departureId, actor: { userId: user.id, role: "DRIVER" } });
    return { ok: true };
  } catch (error) {
    if (error instanceof DomainError) return { ok: false, message: error.message };
    throw error;
  }
}
