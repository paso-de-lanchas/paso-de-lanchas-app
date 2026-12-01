"use server";

import { revalidatePath } from "next/cache";

import { createCloseCashShift } from "@/application/cash/cash-desk";
import { DomainError } from "@/domain/shared/domain-error";
import { PrismaCashShiftRepository } from "@/infrastructure/cash/prisma-cash-shift-repository";
import { getCurrentStaffPost } from "@/lib/auth/auth";
import { assertRole } from "@/lib/auth/require-role";

export type CloseShiftState =
  | { status: "idle" }
  | { status: "success"; message: string }
  | { status: "error"; message: string };

/** Cierra el turno de caja del administrador de la sesión (sin datos del formulario). */
export async function closeCashShiftAction(): Promise<CloseShiftState> {
  const admin = await assertRole("ADMIN");
  try {
    const { deviceId } = await getCurrentStaffPost(admin.id);
    const closed = await createCloseCashShift(new PrismaCashShiftRepository())({
      adminId: admin.id,
      deviceId,
    });
    revalidatePath("/admin/caja");
    return {
      status: "success",
      message: `Turno cerrado. Efectivo a entregar: ${closed.cut.total.format()}.`,
    };
  } catch (error) {
    if (error instanceof DomainError) return { status: "error", message: error.message };
    throw error;
  }
}
