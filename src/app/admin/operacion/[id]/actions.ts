"use server";

import { revalidatePath } from "next/cache";
import { after } from "next/server";
import { z } from "zod";
import { getCurrentStaffPost } from "@/lib/auth/auth";
import { assertRole } from "@/lib/auth/require-role";
import { prisma } from "@/infrastructure/db/prisma";
import { prismaAuditLogger } from "@/infrastructure/audit/prisma-audit-logger";
import { PrismaDepartureRepository } from "@/infrastructure/departures/prisma-departure-repository";
import { WebPushSender } from "@/infrastructure/notifications/web-push-sender";
import { createCancelDeparture } from "@/application/departures/cancel-departure";
import { createPushPersonalNotifications } from "@/application/notifications/push-personal-notifications";
import { DomainError } from "@/domain/shared/domain-error";
import { shortTextSchema, uuidSchema } from "@/domain/shared/validators";

import { assertDepartureInArea } from "../area-guard";

export interface CancelDepartureActionState {
  ok: boolean;
  message: string;
}

const systemClock = {
  now: () => new Date(),
};

const cancelSchema = z.object({
  departureId: uuidSchema(),
  cancelReason: shortTextSchema({ min: 1, max: 300, requiredMessage: "El motivo es obligatorio." }),
});

function formatCancelError(err: unknown): string {
  if (err instanceof DomainError) return err.message;
  if (err instanceof z.ZodError) {
    return "Debes ingresar un motivo válido y un identificador de salida correcto.";
  }
  return "No se pudo cancelar la salida.";
}

export async function cancelDepartureAction(
  input: z.infer<typeof cancelSchema>,
): Promise<CancelDepartureActionState> {
  const user = await assertRole("ADMIN");
  try {
    const parsed = cancelSchema.parse(input);
    const post = await getCurrentStaffPost(user.id);
    await assertDepartureInArea(parsed.departureId, post.area);
    const actorDockId = post.dockId;

    const repo = new PrismaDepartureRepository(prisma);
    const audit = prismaAuditLogger(prisma);
    const cancelUseCase = createCancelDeparture(repo, systemClock, audit);
    const result = await cancelUseCase({
      departureId: parsed.departureId,
      cancelReason: parsed.cancelReason,
      actorUserId: user.id,
      actorDockId,
      actorDeviceId: post.deviceId,
    });

    if (result.notifications.length > 0) {
      const pushPersonalNotifications = createPushPersonalNotifications({
        push: new WebPushSender(),
        schedule: (task) => after(task),
      });
      await pushPersonalNotifications(result.notifications);
    }

    revalidatePath("/admin/operacion");
    revalidatePath(`/admin/operacion/${parsed.departureId}`);

    return {
      ok: true,
      message: `Salida cancelada. Abordajes cancelados: ${result.cancelledBoardingsCount}, reembolsos a monedero: ${result.refundedBalanceCount} ($${result.totalRefundedBalance} MXN), devoluciones en caja: ${result.cashRefundsReady.length}.`,
    };
  } catch (err) {
    return { ok: false, message: formatCancelError(err) };
  }
}
