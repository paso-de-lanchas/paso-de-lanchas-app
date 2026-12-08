"use server";

import { revalidatePath } from "next/cache";
import { after } from "next/server";

import { createSetFare } from "@/application/fares/set-fare";
import { createNotifyPassengers } from "@/application/notifications/notify-passengers";
import { systemClock } from "@/application/shared/ports";
import { buildFareChangedNotification } from "@/domain/notifications/notification";
import { DomainError } from "@/domain/shared/domain-error";
import { prismaAuditLogger } from "@/infrastructure/audit/prisma-audit-logger";
import { prisma } from "@/infrastructure/db/prisma";
import { prismaFareRepository } from "@/infrastructure/fares/prisma-fare-repository";
import { PrismaNotificationRepository } from "@/infrastructure/notifications/prisma-notification-repository";
import { WebPushSender } from "@/infrastructure/notifications/web-push-sender";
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
    const vesselKind = formData.get("vesselKind");
    const category = formData.get("category");
    const vehicleTypeId = formData.get("vehicleTypeId")
      ? Number(formData.get("vehicleTypeId"))
      : null;

    const now = systemClock.now();
    const currentFares = await fares.listCurrentFares(now);
    const previousFare = currentFares.find(
      (f) =>
        f.vesselKind === vesselKind && f.category === category && f.vehicleTypeId === vehicleTypeId,
    );

    const saved = await createSetFare({
      fares,
      audit: prismaAuditLogger(prisma),
      clock: { now: () => now },
    })(
      {
        vesselKind,
        category,
        vehicleTypeId,
        amount: formData.get("amount"),
        validFrom: rawValidFrom,
      },
      user.id,
    );

    try {
      const notifyPassengers = createNotifyPassengers({
        repo: new PrismaNotificationRepository(),
        push: new WebPushSender(),
        clock: systemClock,
        schedulePush: (task) => after(task),
      });
      const draft = buildFareChangedNotification({
        vesselKind: saved.vesselKind,
        category: saved.category,
        vehicleTypeName: saved.vehicleTypeName,
        previousAmountCents: previousFare ? previousFare.amount.cents : null,
        newAmountCents: saved.amount.cents,
        validFrom: saved.validFrom,
        now,
      });
      await notifyPassengers(draft, { url: "/pasajero/notificaciones" });
    } catch {
      console.error("[tarifas] No se pudo notificar a pasajeros tras actualizar tarifa.");
    }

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
