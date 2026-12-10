import { z } from "zod";

import { parseInput } from "@/application/shared/input-error";
import { systemClock, type Clock } from "@/application/shared/ports";
import { retryConcurrentUpdate } from "@/application/wallet/retry-concurrent-update";
import { MAX_QR_TICKETS } from "@/domain/boarding/boarding";
import {
  passengerCancellationPolicy,
  pickBoardingsToCancel,
} from "@/domain/boarding/passenger-cancellation";
import type { VesselKind } from "@/domain/fares/fare";
import {
  buildPassengerTicketsCancelledNotification,
  type PersonalNotification,
} from "@/domain/notifications/notification";
import { DomainError } from "@/domain/shared/domain-error";
import { uuidSchema } from "@/domain/shared/validators";

import type { PassengerCancellationStore } from "./ports";

export const cancelMyTicketsSchema = z.object({
  saleId: uuidSchema("La compra indicada no es válida."),
  count: z
    .number()
    .int("La cantidad de boletos debe ser un número entero.")
    .min(1, "Debes cancelar al menos 1 boleto.")
    .max(MAX_QR_TICKETS, `Puedes cancelar hasta ${MAX_QR_TICKETS} boletos a la vez.`),
});

export type CancelMyTicketsInput = z.infer<typeof cancelMyTicketsSchema>;

export interface CancelMyTicketsResult {
  vesselKind: VesselKind;
  cancelledCount: number;
  refundCents: number;
  seats: number[];
  remainingCount: number;
  notifications: PersonalNotification[];
}

const CANCEL_REASON_WITH_REFUND = "Cancelado por el pasajero desde la app";
const CANCEL_REASON_NO_REFUND_CLOSED =
  "Cancelado por el pasajero desde la app (sin reembolso: abordaje cerrado)";
const CANCEL_REASON_NO_REFUND_FERRY =
  "Cancelado por el pasajero desde la app (sin reembolso: transbordador)";

/**
 * Permite al pasajero cancelar uno o varios boletos de una compra suya con QR (`QR_BALANCE`):
 * - Lancha (`BOAT`):
 *   - En `QUEUED` o `BOARDING`: reembolsa al saldo en un solo abono `REFUND`.
 *   - En `BOARDING_CLOSED`: libera los lugares sin reembolso.
 * - Transbordador (`FERRY`):
 *   - Solo en `BOARDING`: libera los lugares y espacios de vehículo sin reembolso.
 * Siempre cancela primero los boletos más baratos (descuento o acompañante a pie antes que vehículo).
 */
export function createCancelMyTickets<Tx>(deps: {
  store: PassengerCancellationStore<Tx>;
  clock?: Clock;
}) {
  const clock = deps.clock ?? systemClock;

  return async function cancelMyTickets(
    rawInput: unknown,
    passengerId: string,
  ): Promise<CancelMyTicketsResult> {
    if (!passengerId.trim()) {
      throw new DomainError("UNAUTHENTICATED", "Debes iniciar sesión como pasajero.");
    }

    const input = parseInput<"saleId" | "count", typeof cancelMyTicketsSchema>(
      cancelMyTicketsSchema,
      rawInput,
    );
    const at = clock.now();

    return retryConcurrentUpdate(() =>
      deps.store.run(async (tx) => {
        const locked = await deps.store.lockSaleForPassengerCancellation(
          tx,
          input.saleId,
          passengerId,
        );
        if (!locked) {
          throw new DomainError(
            "SALE_NOT_FOUND",
            "No se encontró una compra activa con esos datos.",
          );
        }

        const policy = passengerCancellationPolicy({
          vesselKind: locked.vesselKind,
          departureStatus: locked.departureStatus,
        });
        if (!policy.allowed) {
          throw new DomainError(policy.code, policy.message);
        }

        const active = locked.boardings.filter((b) => b.status === "BOARDED");
        if (active.length === 0) {
          throw new DomainError(
            "NO_ACTIVE_TICKETS",
            "Ya no tienes boletos activos en esta compra.",
          );
        }

        const selected = pickBoardingsToCancel(active, input.count);
        const totalRefundCents = policy.refund
          ? selected.reduce((sum, ticket) => sum + ticket.amountCents, 0)
          : 0;
        const cancelReason = policy.refund
          ? CANCEL_REASON_WITH_REFUND
          : locked.vesselKind === "FERRY"
            ? CANCEL_REASON_NO_REFUND_FERRY
            : CANCEL_REASON_NO_REFUND_CLOSED;
        const notificationDraft = buildPassengerTicketsCancelledNotification({
          count: selected.length,
          refundCents: policy.refund ? totalRefundCents : null,
          vesselKind: locked.vesselKind,
        });

        const outcome = await deps.store.cancelPassengerTickets(tx, {
          saleId: locked.saleId,
          departureId: locked.departureId,
          passengerId,
          tickets: selected,
          refund: policy.refund,
          cancelReason,
          at,
          notificationDraft,
        });

        return {
          vesselKind: locked.vesselKind,
          cancelledCount: selected.length,
          refundCents: totalRefundCents,
          seats: selected.map((t) => t.seatNumber).sort((a, b) => a - b),
          remainingCount: active.length - selected.length,
          notifications: outcome.notifications,
        };
      }),
    );
  };
}
