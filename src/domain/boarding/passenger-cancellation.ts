import type { VesselKind } from "@/domain/fares/fare";
import { DomainError } from "@/domain/shared/domain-error";

export interface CancellableTicket {
  id?: string;
  amountCents: number;
  seatNumber: number;
}

export type PassengerCancellationPolicy =
  | { allowed: true; refund: boolean }
  | {
      allowed: false;
      code: "FERRY_ONLY_WHILE_BOARDING" | "DEPARTURE_ALREADY_STARTED" | "DEPARTURE_NOT_ACTIVE";
      message: string;
    };

/**
 * Política única de cancelación de boletos (app del pasajero y taquilla):
 * - Lancha (`BOAT`):
 *   - `QUEUED` (apartado en siguiente lancha) o `BOARDING`: se permite con reembolso.
 *   - `BOARDING_CLOSED`: se permite sin reembolso (libera lugares para que el chofer avise).
 *   - `IN_TRANSIT` o `FINISHED`: ya inició el viaje, no se puede cancelar.
 * - Transbordador (`FERRY`):
 *   - Solo mientras la salida está `BOARDING`: se permite sin reembolso (nunca hay devolución).
 *   - `IN_TRANSIT` o `FINISHED`: ya inició el viaje, no se puede cancelar.
 *   - `BOARDING_CLOSED`, `QUEUED` o cualquier otro estado: no se permite cancelar.
 */
export function passengerCancellationPolicy(input: {
  vesselKind: VesselKind;
  departureStatus: string;
}): PassengerCancellationPolicy {
  if (input.departureStatus === "IN_TRANSIT" || input.departureStatus === "FINISHED") {
    return {
      allowed: false,
      code: "DEPARTURE_ALREADY_STARTED",
      message: "El viaje ya inició; ya no se pueden cancelar boletos.",
    };
  }

  if (input.vesselKind === "FERRY") {
    if (input.departureStatus === "BOARDING") {
      return { allowed: true, refund: false };
    }
    if (input.departureStatus === "CANCELLED") {
      return {
        allowed: false,
        code: "DEPARTURE_NOT_ACTIVE",
        message: "Esta salida ya no está activa para cancelar boletos.",
      };
    }
    return {
      allowed: false,
      code: "FERRY_ONLY_WHILE_BOARDING",
      message: "En el transbordador solo puedes cancelar mientras está abordando.",
    };
  }

  if (input.departureStatus === "QUEUED" || input.departureStatus === "BOARDING") {
    return { allowed: true, refund: true };
  }

  if (input.departureStatus === "BOARDING_CLOSED") {
    return { allowed: true, refund: false };
  }

  return {
    allowed: false,
    code: "DEPARTURE_NOT_ACTIVE",
    message: "Esta salida ya no está activa para cancelar boletos.",
  };
}

/**
 * Elige qué `count` boletos cancelar de una venta del pasajero:
 * siempre primero los más baratos (p. ej. descuento Estudiante/INAPAM) y, a igual precio,
 * el número de lugar más alto primero.
 */
export function pickBoardingsToCancel<T extends CancellableTicket>(
  active: readonly T[],
  count: number,
): T[] {
  if (!Number.isSafeInteger(count) || count < 1 || count > active.length) {
    throw new DomainError(
      "INVALID_TICKET_COUNT",
      active.length === 0
        ? "No hay boletos activos para cancelar."
        : `Puedes cancelar entre 1 y ${active.length} ${active.length === 1 ? "boleto" : "boletos"}.`,
    );
  }

  return [...active]
    .sort((a, b) => a.amountCents - b.amountCents || b.seatNumber - a.seatNumber)
    .slice(0, count);
}
