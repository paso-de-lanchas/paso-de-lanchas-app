export type PassengerDepartureStatus =
  "BOARDING" | "BOARDING_CLOSED" | "IN_TRANSIT" | "FINISHED" | "CANCELLED";

export type PassengerTripPhase = "WAITING_DEPARTURE" | "IN_TRANSIT" | "FINISHED" | "CANCELLED";

/** Tiempo durante el cual se muestra la tarjeta "¡Llegaste!" tras finalizar el viaje (30 min). */
export const FINISHED_TRIP_VISIBILITY_MS = 30 * 60 * 1000;

/** Mapea el estado de la salida a la fase visible para el pasajero. */
export function mapDepartureStatusToPassengerPhase(
  status: PassengerDepartureStatus,
): PassengerTripPhase {
  switch (status) {
    case "BOARDING":
    case "BOARDING_CLOSED":
      return "WAITING_DEPARTURE";
    case "IN_TRANSIT":
      return "IN_TRANSIT";
    case "FINISHED":
      return "FINISHED";
    case "CANCELLED":
      return "CANCELLED";
  }
}

/** Calcula la duración del cruce en minutos enteros (mínimo 1 cuando ya inició y llegó). */
export function computeTripDurationMinutes(
  departedAt: Date | null,
  arrivedAt: Date | null,
): number | null {
  if (!departedAt || !arrivedAt) return null;
  const diffMs = arrivedAt.getTime() - departedAt.getTime();
  if (!Number.isFinite(diffMs) || diffMs < 0) return null;
  return Math.max(1, Math.round(diffMs / 60_000));
}

/** Formatea la duración del viaje para la pantalla "¡Llegaste!". */
export function formatTripDurationLabel(minutes: number | null): string {
  if (minutes === null) return "Cruce completado";
  if (minutes < 1) return "Menos de 1 min";
  if (minutes < 60) return `${minutes} min`;
  const hours = Math.floor(minutes / 60);
  const rem = minutes % 60;
  return rem === 0 ? `${hours} h` : `${hours} h ${rem} min`;
}

/** Indica si un viaje finalizado sigue dentro de la ventana de 30 minutos para mostrarse. */
export function isRecentlyFinishedTrip(arrivedAt: Date | null, now: Date = new Date()): boolean {
  if (!arrivedAt) return false;
  const elapsedMs = now.getTime() - arrivedAt.getTime();
  return elapsedMs >= -60_000 && elapsedMs <= FINISHED_TRIP_VISIBILITY_MS;
}

export type PassengerBoardingPollScreen = "qr" | "home";

/**
 * Intervalo en milisegundos para consultar `/api/pasajero/abordaje`.
 * Siempre se mantiene activo mientras la pantalla esté visible y con conexión para detectar
 * nuevos abordajes incluso después de que un viaje anterior haya terminado o sido cancelado.
 */
export function passengerBoardingPollMs(
  status: PassengerDepartureStatus | null,
  screen: PassengerBoardingPollScreen,
): number {
  if (screen === "qr") return 4_000;
  if (status === "FINISHED" || status === "CANCELLED") return 10_000;
  return 5_000;
}
