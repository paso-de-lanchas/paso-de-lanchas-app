import type { DepartureStatus } from "@/domain/departures/departure-state";

export function canStartTrip(status: DepartureStatus): boolean {
  return status === "BOARDING" || status === "BOARDING_CLOSED";
}

export function canFinishTrip(status: DepartureStatus): boolean {
  return status === "IN_TRANSIT";
}

export function minutesInTransit(departedAt: Date, now: Date): number {
  return Math.max(0, Math.floor((now.getTime() - departedAt.getTime()) / 60_000));
}

/** RF-076: el viaje lleva más minutos en tránsito que el máximo configurado. */
export function isTripOverdue(departedAt: Date, now: Date, maxMinutes: number): boolean {
  return minutesInTransit(departedAt, now) > maxMinutes;
}
