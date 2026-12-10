"use server";

import { revalidatePath } from "next/cache";
import { after } from "next/server";

import { createCancelMyTickets } from "@/application/boarding/cancel-my-tickets";
import { createPushPersonalNotifications } from "@/application/notifications/push-personal-notifications";
import { InputError } from "@/application/shared/input-error";
import { DomainError } from "@/domain/shared/domain-error";
import { Money } from "@/domain/shared/money";
import { PrismaBoardingStore } from "@/infrastructure/boarding/prisma-boarding-store";
import { WebPushSender } from "@/infrastructure/notifications/web-push-sender";
import { assertRole } from "@/lib/auth/require-role";

export type CancelMyTicketsActionResult =
  | {
      ok: true;
      message: string;
      cancelledCount: number;
      refundCents: number;
      remainingCount: number;
    }
  | { ok: false; message: string };

const store = new PrismaBoardingStore();
const cancelMyTickets = createCancelMyTickets({ store });

function firstInputError(error: InputError): string {
  return Object.values(error.fieldErrors)[0] ?? error.message;
}

export async function cancelMyTicketsAction(input: {
  saleId: string;
  count: number;
}): Promise<CancelMyTicketsActionResult> {
  const passenger = await assertRole("PASSENGER");

  try {
    const result = await cancelMyTickets(input, passenger.id);

    if (result.notifications.length > 0) {
      const pushPersonalNotifications = createPushPersonalNotifications({
        push: new WebPushSender(),
        schedule: (task) => after(task),
      });
      await pushPersonalNotifications(result.notifications);
    }

    revalidatePath("/pasajero");
    revalidatePath("/pasajero/qr");
    revalidatePath("/pasajero/saldo");
    revalidatePath("/pasajero/viajes");
    revalidatePath("/pasajero/notificaciones");

    const plural = result.cancelledCount === 1 ? "boleto" : "boletos";
    const message =
      result.refundCents > 0
        ? `Cancelaste ${result.cancelledCount} ${plural}. Te reembolsamos ${Money.fromCents(result.refundCents).format()} a tu saldo.`
        : result.vesselKind === "FERRY"
          ? `Cancelaste ${result.cancelledCount} ${plural}. En el transbordador no hay reembolso.`
          : `Cancelaste ${result.cancelledCount} ${plural}. No hubo reembolso porque el abordaje ya estaba cerrado.`;

    return {
      ok: true,
      message,
      cancelledCount: result.cancelledCount,
      refundCents: result.refundCents,
      remainingCount: result.remainingCount,
    };
  } catch (error) {
    if (error instanceof InputError || error instanceof DomainError) {
      return {
        ok: false,
        message: error instanceof InputError ? firstInputError(error) : error.message,
      };
    }
    throw error;
  }
}
