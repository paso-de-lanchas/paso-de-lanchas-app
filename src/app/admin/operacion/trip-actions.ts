"use server";

import { systemClock } from "@/application/shared/ports";
import { createStartTrip } from "@/application/trips/start-trip";
import { DomainError } from "@/domain/shared/domain-error";
import { prisma } from "@/infrastructure/db/prisma";
import { PrismaTripRepository } from "@/infrastructure/trips/prisma-trip-repository";
import { assertRole } from "@/lib/auth/require-role";

export type AdminTripActionResult = { ok: true } | { ok: false; message: string };

export async function startTripAsAdminAction(departureId: string): Promise<AdminTripActionResult> {
  const user = await assertRole("ADMIN");
  const dbUser = await prisma.user.findUnique({
    where: { id: user.id },
    select: { dockId: true },
  });
  try {
    const startTrip = createStartTrip(new PrismaTripRepository(prisma), systemClock);
    await startTrip({
      departureId,
      actor: { userId: user.id, role: "ADMIN", dockId: dbUser?.dockId ?? null },
    });
    return { ok: true };
  } catch (error) {
    if (error instanceof DomainError) return { ok: false, message: error.message };
    throw error;
  }
}

import { composeFinishTrip } from "@/infrastructure/trips/compose-finish-trip";

export async function finishTripAsAdminAction(departureId: string): Promise<AdminTripActionResult> {
  const user = await assertRole("ADMIN");
  const dbUser = await prisma.user.findUnique({ where: { id: user.id }, select: { dockId: true } });
  try {
    await composeFinishTrip()({
      departureId,
      actor: { userId: user.id, role: "ADMIN", dockId: dbUser?.dockId ?? null },
    });
    return { ok: true };
  } catch (error) {
    if (error instanceof DomainError) return { ok: false, message: error.message };
    throw error;
  }
}
