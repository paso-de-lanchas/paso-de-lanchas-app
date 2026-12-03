"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";

import { createCloseCashShift } from "@/application/cash/cash-desk";
import { DomainError } from "@/domain/shared/domain-error";
import { PrismaCashShiftRepository } from "@/infrastructure/cash/prisma-cash-shift-repository";
import { getCurrentStaffPost } from "@/lib/auth/auth";
import { assertRole } from "@/lib/auth/require-role";

export type CloseShiftState =
  | { status: "idle" }
  | { status: "success"; message: string }
  | { status: "error"; message: string };

const closeShiftSchema = z.object({
  countedCash: z
    .string()
    .trim()
    .optional()
    .transform((v) => {
      if (!v) return null;
      const num = Number(v);
      return Number.isFinite(num) && num >= 0 ? Math.round(num * 100) : NaN;
    }),
  differenceNote: z
    .string()
    .trim()
    .max(500, "La explicación no puede exceder 500 caracteres.")
    .optional(),
});

/** Cierra el turno de caja del administrador de la sesión con conteo opcional y bitácora. */
export async function closeCashShiftAction(
  _previous: CloseShiftState,
  formData?: FormData,
): Promise<CloseShiftState> {
  const admin = await assertRole("ADMIN");
  try {
    const parsed = closeShiftSchema.safeParse({
      countedCash: formData?.get("countedCash") ? String(formData.get("countedCash")) : undefined,
      differenceNote: formData?.get("differenceNote")
        ? String(formData.get("differenceNote"))
        : undefined,
    });
    if (
      !parsed.success ||
      (parsed.data.countedCash !== null && Number.isNaN(parsed.data.countedCash))
    ) {
      return {
        status: "error",
        message: "El efectivo contado debe ser un número igual o mayor a 0.",
      };
    }

    const { deviceId } = await getCurrentStaffPost(admin.id);
    const closed = await createCloseCashShift(new PrismaCashShiftRepository())({
      adminId: admin.id,
      deviceId,
      countedCashCents: parsed.data.countedCash,
      differenceNote: parsed.data.differenceNote ?? null,
    });
    revalidatePath("/admin/caja");
    revalidatePath("/admin");
    return {
      status: "success",
      message: `Turno cerrado. Efectivo a entregar: ${closed.cut.total.format()}.`,
    };
  } catch (error) {
    if (error instanceof DomainError) return { status: "error", message: error.message };
    throw error;
  }
}
