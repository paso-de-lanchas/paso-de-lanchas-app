import type { Clock } from "@/application/shared/ports";
import { DomainError } from "@/domain/shared/domain-error";
import { elapsedSeconds, mexicoCityDayBounds } from "@/domain/trips/trip-rules";

import type { DriverTodayTrip, DriverTodayTripsReader } from "./ports";

export interface DriverTodayTripItem extends DriverTodayTrip {
  durationSeconds: number;
}

export interface DriverTodayTripsSummary {
  trips: DriverTodayTripItem[];
  totalTrips: number;
  totalPassengers: number;
}

/**
 * Viajes finalizados del chofer durante el día actual en hora de México (`America/Mexico_City`).
 * Solo consulta viajes del chofer de la sesión.
 */
export function createListDriverTodayTrips(reader: DriverTodayTripsReader, clock: Clock) {
  return async function listDriverTodayTrips(driverId: string): Promise<DriverTodayTripsSummary> {
    if (!driverId.trim()) {
      throw new DomainError("INVALID_TRIP_INPUT", "Falta la identidad del chofer.");
    }

    const { start, end } = mexicoCityDayBounds(clock.now());
    const rows = await reader.listFinishedTripsByDriverInRange(driverId, start, end);

    const trips: DriverTodayTripItem[] = rows.map((row) => ({
      ...row,
      durationSeconds: elapsedSeconds(row.departedAt, row.arrivedAt),
    }));

    const totalPassengers = trips.reduce((acc, trip) => acc + trip.occupiedSeats, 0);

    return {
      trips,
      totalTrips: trips.length,
      totalPassengers,
    };
  };
}
