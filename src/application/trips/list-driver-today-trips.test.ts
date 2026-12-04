import { describe, expect, it, vi } from "vitest";

import type { Clock } from "@/application/shared/ports";
import { DomainError } from "@/domain/shared/domain-error";

import { toDriverTodayTripsView } from "./driver-views";
import { createListDriverTodayTrips } from "./list-driver-today-trips";
import type { DriverTodayTrip, DriverTodayTripsReader } from "./ports";

const NOW = new Date("2026-12-04T18:00:00.000Z"); // 12:00 en México
const clock: Clock = { now: () => NOW };

const sampleTrips: DriverTodayTrip[] = [
  {
    id: "trip-2",
    vesselCode: "L-01",
    vesselName: "Lancha 01",
    vesselKind: "BOAT",
    originDockName: "Villa Allende",
    destinationDockName: "Coatzacoalcos",
    occupiedSeats: 24,
    passengerCapacity: 40,
    departedAt: new Date("2026-12-04T16:10:00.000Z"), // 10:10 MX
    arrivedAt: new Date("2026-12-04T16:21:00.000Z"), // 10:21 MX (11 min)
  },
  {
    id: "trip-1",
    vesselCode: "L-01",
    vesselName: "Lancha 01",
    vesselKind: "BOAT",
    originDockName: "Coatzacoalcos",
    destinationDockName: "Villa Allende",
    occupiedSeats: 36,
    passengerCapacity: 40,
    departedAt: new Date("2026-12-04T15:00:00.000Z"), // 09:00 MX
    arrivedAt: new Date("2026-12-04T15:09:30.000Z"), // 09:09 MX (9 min 30 s)
  },
];

describe("listDriverTodayTrips", () => {
  it("consulta solo viajes del día en hora de México y calcula duración y totales", async () => {
    const reader: DriverTodayTripsReader = {
      listFinishedTripsByDriverInRange: vi.fn(async () => sampleTrips),
    };
    const listToday = createListDriverTodayTrips(reader, clock);

    const summary = await listToday("driver-1");

    expect(reader.listFinishedTripsByDriverInRange).toHaveBeenCalledWith(
      "driver-1",
      new Date("2026-12-04T06:00:00.000Z"),
      new Date("2026-12-05T06:00:00.000Z"),
    );
    expect(summary.totalTrips).toBe(2);
    expect(summary.totalPassengers).toBe(60);
    expect(summary.trips[0].durationSeconds).toBe(660);
    expect(summary.trips[1].durationSeconds).toBe(570);

    const view = toDriverTodayTripsView(summary);
    expect(view.trips[0].departedTimeLabel).toBe("10:10");
    expect(view.trips[0].arrivedTimeLabel).toBe("10:21");
    expect(view.trips[0].durationLabel).toBe("11 min");
    expect(view.trips[1].durationLabel).toBe("9 min 30 s");
  });

  it("devuelve totales en cero si no hay viajes hoy", async () => {
    const reader: DriverTodayTripsReader = {
      listFinishedTripsByDriverInRange: vi.fn(async () => []),
    };
    const summary = await createListDriverTodayTrips(reader, clock)("driver-1");
    expect(summary).toEqual({ trips: [], totalTrips: 0, totalPassengers: 0 });
  });

  it("rechaza un identificador de chofer vacío", async () => {
    const reader: DriverTodayTripsReader = {
      listFinishedTripsByDriverInRange: vi.fn(async () => []),
    };
    await expect(createListDriverTodayTrips(reader, clock)("  ")).rejects.toThrow(DomainError);
    expect(reader.listFinishedTripsByDriverInRange).not.toHaveBeenCalled();
  });
});
