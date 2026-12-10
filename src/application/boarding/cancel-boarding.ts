import { z } from "zod";

import { parseInput } from "@/application/shared/input-error";
import { systemClock, type Clock } from "@/application/shared/ports";
import { retryConcurrentUpdate } from "@/application/wallet/retry-concurrent-update";
import { BoardingError } from "@/domain/boarding/boarding";
import { assessTicketOfficeCancellation } from "@/domain/boarding/boarding-cancellation";
import {
  buildBoardingCancelledNoRefundNotification,
  buildBoardingCancelledRefundNotification,
} from "@/domain/notifications/notification";
import { shortTextSchema, uuidSchema } from "@/domain/shared/validators";

import type { BoardingCancellationStore } from "./ports";

export const cancelBoardingSchema = z.object({
  boardingId: uuidSchema("El abordaje no es válido."),
  reason: shortTextSchema({
    min: 1,
    max: 500,
    requiredMessage: "Escribe el motivo de la cancelación.",
  }),
});

export interface CancelBoardingActor {
  adminId: string;
  dockId: string | null;
  deviceId: string | null;
}

export function createCancelBoarding<Tx>(deps: {
  store: BoardingCancellationStore<Tx>;
  clock?: Clock;
}) {
  const clock = deps.clock ?? systemClock;

  return async function cancelBoarding(rawInput: unknown, actor: CancelBoardingActor) {
    const dockId = actor.dockId;
    const deviceId = actor.deviceId;
    if (!dockId) {
      throw new BoardingError("NO_DOCK_ASSIGNED", "Tu cuenta no tiene un muelle asignado.");
    }
    if (!deviceId) {
      throw new BoardingError(
        "AUTHORIZED_DEVICE_REQUIRED",
        "Cancela el abordaje desde una computadora autorizada del muelle.",
      );
    }

    const input = parseInput<"boardingId" | "reason", typeof cancelBoardingSchema>(
      cancelBoardingSchema,
      rawInput,
    );
    const at = clock.now();

    return retryConcurrentUpdate(() =>
      deps.store.run(async (tx) => {
        const boarding = await deps.store.lockBoardingForCancellation(tx, dockId, input.boardingId);
        if (!boarding) {
          throw new BoardingError(
            "BOARDING_NOT_FOUND",
            "No se encontró un abordaje activo de este muelle.",
          );
        }
        const { refund } = assessTicketOfficeCancellation(
          boarding.boardingStatus,
          boarding.departureStatus,
          boarding.vesselKind,
        );
        const refundMethod = !refund
          ? ("NONE" as const)
          : boarding.paymentMethod === "CASH"
            ? ("CASH" as const)
            : ("BALANCE" as const);
        const refundedAmountCents = refund ? boarding.amount.cents : 0;

        const notificationDraft = boarding.passengerId
          ? refund && boarding.paymentMethod === "BALANCE"
            ? buildBoardingCancelledRefundNotification({
                refundAmountCents: boarding.amount.cents,
                reason: input.reason,
              })
            : !refund
              ? buildBoardingCancelledNoRefundNotification({
                  reason: input.reason,
                  vesselKind: boarding.vesselKind,
                })
              : null
          : null;

        const cancelOutcome = await deps.store.cancelBoarding(tx, {
          boarding,
          adminId: actor.adminId,
          deviceId,
          reason: input.reason,
          refund,
          at,
          notificationDraft,
        });
        return {
          boardingId: boarding.boardingId,
          saleId: boarding.saleId,
          vesselKind: boarding.vesselKind,
          seatNumber: boarding.seatNumber,
          fareCategory: boarding.fareCategory,
          amountCents: boarding.amount.cents,
          refundedAmountCents,
          refundMethod,
          refunded: refund,
          paymentMethod: boarding.paymentMethod,
          reason: input.reason,
          notifications: cancelOutcome.notifications,
        };
      }),
    );
  };
}
