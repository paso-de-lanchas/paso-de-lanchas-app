"use server";

import { revalidatePath } from "next/cache";

import { DomainError } from "@/domain/shared/domain-error";
import { composeFinishTrip } from "@/infrastructure/trips/compose-finish-trip";
import { getCurrentStaffPost } from "@/lib/auth/auth";
import { assertRole } from "@/lib/auth/require-role";

import { assertDepartureInArea } from "./area-guard";

export type AdminTripActionResult = { ok: true } | { ok: false; message: string };

/** Respaldo del administrador: terminar un viaje en tránsito si el chofer no pudo hacerlo. */
export async function finishTripAsAdminAction(departureId: string): Promise<AdminTripActionResult> {
  const user = await assertRole("ADMIN");
  const post = await getCurrentStaffPost(user.id);
  try {
    await assertDepartureInArea(departureId, post.area);
    await composeFinishTrip()({
      departureId,
      actor: { userId: user.id, role: "ADMIN", dockId: post.dockId },
    });
    revalidatePath("/admin/operacion");
    revalidatePath("/admin");
    return { ok: true };
  } catch (error) {
    if (error instanceof DomainError) return { ok: false, message: error.message };
    throw error;
  }
}
