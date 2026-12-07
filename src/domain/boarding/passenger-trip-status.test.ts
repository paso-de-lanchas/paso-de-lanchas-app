import { describe, expect, it } from "vitest";

import {
  computeTripDurationMinutes,
  FINISHED_TRIP_VISIBILITY_MS,
  formatTripDurationLabel,
  isRecentlyFinishedTrip,
  mapDepartureStatusToPassengerPhase,
  shouldPollPassengerBoarding,
} from "./passenger-trip-status";

describe("passenger trip status domain rules", () => {
  it("mapea cada estado de salida a la fase visible del pasajero", () => {
    expect(mapDepartureStatusToPassengerPhase("BOARDING")).toBe("WAITING_DEPARTURE");
    expect(mapDepartureStatusToPassengerPhase("BOARDING_CLOSED")).toBe("WAITING_DEPARTURE");
    expect(mapDepartureStatusToPassengerPhase("IN_TRANSIT")).toBe("IN_TRANSIT");
    expect(mapDepartureStatusToPassengerPhase("FINISHED")).toBe("FINISHED");
    expect(mapDepartureStatusToPassengerPhase("CANCELLED")).toBe("CANCELLED");
  });

  it("calcula y formatea la duración del cruce", () => {
    const start = new Date("2026-12-06T18:00:00Z");
    const end = new Date("2026-12-06T18:11:20Z");
    expect(computeTripDurationMinutes(start, end)).toBe(11);
    expect(computeTripDurationMinutes(start, new Date("2026-12-06T18:00:20Z"))).toBe(1);
    expect(computeTripDurationMinutes(null, end)).toBeNull();

    expect(formatTripDurationLabel(11)).toBe("11 min");
    expect(formatTripDurationLabel(65)).toBe("1 h 5 min");
    expect(formatTripDurationLabel(null)).toBe("Cruce completado");
  });

  it("muestra viajes terminados durante 30 minutos tras arrivedAt y detiene el polling al terminar", () => {
    const now = new Date("2026-12-06T18:30:00Z");
    const fiveMinAgo = new Date(now.getTime() - 5 * 60_000);
    const thirtyOneMinAgo = new Date(now.getTime() - FINISHED_TRIP_VISIBILITY_MS - 60_000);

    expect(isRecentlyFinishedTrip(fiveMinAgo, now)).toBe(true);
    expect(isRecentlyFinishedTrip(thirtyOneMinAgo, now)).toBe(false);
    expect(isRecentlyFinishedTrip(null, now)).toBe(false);

    expect(shouldPollPassengerBoarding("BOARDING")).toBe(true);
    expect(shouldPollPassengerBoarding("BOARDING_CLOSED")).toBe(true);
    expect(shouldPollPassengerBoarding("IN_TRANSIT")).toBe(true);
    expect(shouldPollPassengerBoarding("FINISHED")).toBe(false);
    expect(shouldPollPassengerBoarding("CANCELLED")).toBe(false);
  });
});
