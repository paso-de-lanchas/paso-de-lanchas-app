import type { VesselKind } from "@/domain/fares/fare";
import { DomainError } from "@/domain/shared/domain-error";

import { passengerCancellationPolicy } from "./passenger-cancellation";

export interface TicketOfficeCancellationPolicy {
  refund: boolean;
}

/**
 * Política de cancelación desde taquilla (misma regla que la app del pasajero):
 * - Lancha (`BOAT`):
 *   - Salida `BOARDING` o `QUEUED` (apartado): se permite con devolución.
 *   - Salida `BOARDING_CLOSED`: se permite sin devolución.
 *   - Salida `IN_TRANSIT`, `FINISHED` o `CANCELLED`: no se permite.
 * - Transbordador (`FERRY`):
 *   - Solo salida `BOARDING`: se permite sin devolución (ni a saldo ni en efectivo).
 *   - Cualquier otro estado (`BOARDING_CLOSED`, `QUEUED`, `IN_TRANSIT`, `FINISHED`, `CANCELLED`): no se permite.
 */
export function assessTicketOfficeCancellation(
  boardingStatus: string,
  departureStatus: string,
  vesselKind: VesselKind = "BOAT",
): TicketOfficeCancellationPolicy {
  if (boardingStatus !== "BOARDED") {
    throw new DomainError(
      "BOARDING_NOT_CANCELLABLE",
      "Este abordaje ya fue cancelado o reasignado.",
    );
  }

  const policy = passengerCancellationPolicy({ vesselKind, departureStatus });
  if (!policy.allowed) {
    if (policy.code === "DEPARTURE_ALREADY_STARTED") {
      throw new DomainError(
        "DEPARTURE_ALREADY_STARTED",
        "No se puede cancelar un abordaje cuando el viaje ya inició o finalizó.",
      );
    }
    throw new DomainError(policy.code, policy.message);
  }

  return { refund: policy.refund };
}

export function assertCanCancelBoarding(
  boardingStatus: string,
  departureStatus: string,
  vesselKind: VesselKind = "BOAT",
): void {
  assessTicketOfficeCancellation(boardingStatus, departureStatus, vesselKind);
}
