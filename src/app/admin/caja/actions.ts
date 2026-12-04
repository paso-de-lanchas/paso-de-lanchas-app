"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";

import { createCloseCashShift } from "@/application/cash/cash-desk";
import { DomainError } from "@/domain/shared/domain-error";
import { longTextSchema, pesoAmountSchema } from "@/domain/shared/validators";
import { PrismaCashShiftRepository } from "@/infrastructure/cash/prisma-cash-shift-repository";
import { getCurrentStaffPost } from "@/lib/auth/auth";
import { assertRole } from "@/lib/auth/require-role";

export type CloseShiftState =
  | { status: "idle" }
  | { status: "success"; message: string }
  | {
      status: "needs_note";
      expectedCents: number;
      countedCashCents: number;
      differenceCents: number;
      message: string;
    }
  | { status: "error"; message: string };

const closeShiftSchema = z.object({
  countedCash: pesoAmountSchema({
    min: 0,
    max: 1_000_000,
    invalidMessage:
      "El efectivo contado debe ser un número igual o mayor a 0 con máximo 2 decimales.",
  }).transform((v) => Math.round(v * 100)),
  differenceNote: longTextSchema({
    min: 1,
    max: 500,
    tooLongMessage: "La explicación no puede exceder 500 caracteres.",
  }).optional(),
});

/** Cierra el turno de caja del administrador con arqueo ciego y bitácora. */
export async function closeCashShiftAction(
  _previous: CloseShiftState,
  formData?: FormData,
): Promise<CloseShiftState> {
  const admin = await assertRole("ADMIN");
  try {
    const parsed = closeShiftSchema.safeParse({
      countedCash: String(formData?.get("countedCash") ?? ""),
      differenceNote: formData?.get("differenceNote")
        ? String(formData.get("differenceNote"))
        : undefined,
    });
    if (!parsed.success) {
      return {
        status: "error",
        message:
          parsed.error.issues[0]?.message ??
          "El efectivo contado debe ser un número igual o mayor a 0 con máximo 2 decimales.",
      };
    }

    const { deviceId } = await getCurrentStaffPost(admin.id);
    const result = await createCloseCashShift(new PrismaCashShiftRepository())({
      adminId: admin.id,
      deviceId,
      countedCashCents: parsed.data.countedCash,
      differenceNote: parsed.data.differenceNote ?? null,
    });

    if (result.status === "DIFFERENCE_NOTE_REQUIRED") {
      return {
        status: "needs_note",
        expectedCents: result.expectedCents,
        countedCashCents: result.countedCashCents,
        differenceCents: result.differenceCents,
        message:
          result.differenceCents < 0
            ? "Hay un faltante respecto al efectivo esperado. Escribe una explicación para cerrar el turno."
            : "Hay un sobrante respecto al efectivo esperado. Escribe una explicación para cerrar el turno.",
      };
    }

    revalidatePath("/admin/caja");
    revalidatePath("/admin");
    return {
      status: "success",
      message: `Turno cerrado. Efectivo a entregar: ${result.shift.cut.total.format()}.`,
    };
  } catch (error) {
    if (error instanceof DomainError) return { status: "error", message: error.message };
    throw error;
  }
}
