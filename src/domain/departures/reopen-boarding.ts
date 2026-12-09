import type { DepartureStatus } from "@/domain/departures/departure-state";
import { DomainError } from "@/domain/shared/domain-error";

export interface ReopenBoardingCandidate {
  status: DepartureStatus;
  occupiedSeats: number;
  passengerCapacity: number;
}

export interface OtherBoardingDeparture {
  id: string;
  vesselName: string;
  vesselCode: string;
  passengerCount: number;
}

export interface AssessReopenBoardingInput {
  departure: ReopenBoardingCandidate;
  otherBoarding: OtherBoardingDeparture | null;
}

export interface ReopenBoardingDecision {
  ok: true;
  demoteDepartureId: string | null;
}

/**
 * Indica si una salida cumple las condiciones básicas para mostrar la acción de reabrir abordaje:
 * está en `BOARDING_CLOSED` y todavía tiene lugares disponibles.
 */
export function canReopenDeparture(departure: ReopenBoardingCandidate): boolean {
  return (
    departure.status === "BOARDING_CLOSED" && departure.occupiedSeats < departure.passengerCapacity
  );
}

/**
 * Evalúa si se puede reabrir el abordaje de una salida cerrada.
 * Si otra salida del mismo muelle y tipo ya está abordando sin pasajeros, indica su ID para
 * devolverla al primer lugar de la fila; si ya tiene pasajeros, lanza `NEXT_BOARDING_HAS_PASSENGERS`.
 */
export function assessReopenBoarding({
  departure,
  otherBoarding,
}: AssessReopenBoardingInput): ReopenBoardingDecision {
  if (departure.status === "IN_TRANSIT" || departure.status === "FINISHED") {
    throw new DomainError(
      "TRIP_ALREADY_STARTED",
      "El viaje ya inició; no se puede reabrir el abordaje.",
    );
  }

  if (departure.status !== "BOARDING_CLOSED") {
    throw new DomainError(
      "INVALID_DEPARTURE_TRANSITION",
      "Solo se puede reabrir una salida con el abordaje cerrado.",
    );
  }

  if (departure.occupiedSeats >= departure.passengerCapacity) {
    throw new DomainError(
      "DEPARTURE_FULL",
      "La embarcación ya está llena; no se puede reabrir el abordaje.",
    );
  }

  if (otherBoarding) {
    if (otherBoarding.passengerCount > 0) {
      const passengerLabel = otherBoarding.passengerCount === 1 ? "pasajero" : "pasajeros";
      throw new DomainError(
        "NEXT_BOARDING_HAS_PASSENGERS",
        `No se puede reabrir: ${otherBoarding.vesselName} (${otherBoarding.vesselCode}) ya está abordando con ${otherBoarding.passengerCount} ${passengerLabel}. Cierra o cancela ese abordaje primero.`,
      );
    }
    return { ok: true, demoteDepartureId: otherBoarding.id };
  }

  return { ok: true, demoteDepartureId: null };
}

/**
 * Recorre las salidas en fila existentes para dejar libre la posición 1 (empezando en 2)
 * conservando su orden actual.
 */
export function requeueAtFront(
  queued: ReadonlyArray<{ id: string }>,
): Array<{ id: string; queuePosition: number }> {
  return queued.map((item, index) => ({
    id: item.id,
    queuePosition: index + 2,
  }));
}
