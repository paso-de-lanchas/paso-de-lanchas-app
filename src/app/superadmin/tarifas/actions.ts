"use server";

import { revalidatePath } from "next/cache";

import { createSetFare } from "@/application/fares/set-fare";
import { DomainError } from "@/domain/shared/domain-error";
import { prismaAuditLogger } from "@/infrastructure/audit/prisma-audit-logger";
import { prisma } from "@/infrastructure/db/prisma";
import { prismaFareRepository } from "@/infrastructure/fares/prisma-fare-repository";
import { assertRole } from "@/lib/auth/require-role";

export interface FareActionState {
  status: "idle" | "success" | "error";
  message: string | null;
}

/** Convierte un datetime-local (hora de México, UTC-6) a ISO con zona horaria. */
function parseMexicoDateTimeLocal(raw: string): string | null {
  const trimmed = raw.trim();
  if (!trimmed) return null;
  if (/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(trimmed)) {
    return `${trimmed}:00-06:00`;
  }
  return trimmed;
}

export async function setFareAction(
  _prevState: FareActionState,
  formData: FormData,
): Promise<FareActionState> {
  const user = await assertRole("SUPERADMIN");
  const fares = prismaFareRepository(prisma);

  const effectiveMode = String(formData.get("effectiveMode") ?? "now");
  const rawValidFrom =
    effectiveMode === "scheduled"
      ? parseMexicoDateTimeLocal(String(formData.get("validFrom") ?? ""))
      : null;

  try {
    const saved = await createSetFare({
      fares,
      audit: prismaAuditLogger(prisma),
      clock: { now: () => new Date() },
    })(
      {
        vesselKind: formData.get("vesselKind"),
        category: formData.get("category"),
        vehicleTypeId: formData.get("vehicleTypeId") ? Number(formData.get("vehicleTypeId")) : null,
        amount: formData.get("amount"),
        validFrom: rawValidFrom,
      },
      user.id,
    );

    revalidatePath("/superadmin/tarifas");
    revalidatePath("/pasajero");
    return {
      status: "success",
      message:
        effectiveMode === "scheduled"
          ? `Tarifa programada en $${saved.amount.toDecimalString()}. Quedó registrada en la bitácora.`
          : `Tarifa actualizada a $${saved.amount.toDecimalString()}. Entra en vigor de inmediato.`,
    };
  } catch (error) {
    if (error instanceof DomainError) {
      return { status: "error", message: error.message };
    }
    throw error;
  }
}
