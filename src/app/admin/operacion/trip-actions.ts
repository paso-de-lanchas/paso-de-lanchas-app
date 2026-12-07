"use server";

import { revalidatePath } from "next/cache";

import { DomainError } from "@/domain/shared/domain-error";
import { prisma } from "@/infrastructure/db/prisma";
import { composeFinishTrip } from "@/infrastructure/trips/compose-finish-trip";
import { assertRole } from "@/lib/auth/require-role";

export type AdminTripActionResult = { ok: true } | { ok: false; message: string };

/** Respaldo del administrador: terminar un viaje en tránsito si el chofer no pudo hacerlo. */
export async function finishTripAsAdminAction(departureId: string): Promise<AdminTripActionResult> {
  const user = await assertRole("ADMIN");
  const dbUser = await prisma.user.findUnique({ where: { id: user.id }, select: { dockId: true } });
  try {
    await composeFinishTrip()({
      departureId,
      actor: { userId: user.id, role: "ADMIN", dockId: dbUser?.dockId ?? null },
    });
    revalidatePath("/admin/operacion");
    revalidatePath("/admin");
    return { ok: true };
  } catch (error) {
    if (error instanceof DomainError) return { ok: false, message: error.message };
    throw error;
  }
}
