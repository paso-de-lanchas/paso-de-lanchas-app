import { describe, expect, it } from "vitest";

import { DomainError } from "@/domain/shared/domain-error";
import type { DepartureStatus } from "@/domain/departures/departure-state";

import { createListDockTrips } from "./list-dock-trips";
import type { DockTrip } from "./ports";

const NOW = new Date("2026-11-28T16:30:00.000Z");
const clock = { now: () => NOW };

function trip(status: DepartureStatus, departedMinutesAgo: number | null): DockTrip {
  return {
    id: `t-${status}`,
    vesselCode: "L-01",
    vesselName: "Lancha 1",
    vesselKind: "BOAT",
    status,
    originDockName: "Coatzacoalcos",
    destinationDockName: "Villa Allende",
    occupiedSeats: 10,
    passengerCapacity: 40,
    departedAt:
      departedMinutesAgo === null ? null : new Date(NOW.getTime() - departedMinutesAgo * 60_000),
  };
}

const listWith = (...trips: DockTrip[]) =>
  createListDockTrips({ listActiveTripsByDock: async () => trips }, clock);

describe("listDockTrips", () => {
  it("marca como vencido solo el viaje que pasó del máximo", async () => {
    const [ok, late] = await listWith(trip("IN_TRANSIT", 30), trip("IN_TRANSIT", 90))("d-1", 60);
    expect(ok.overdue).toBe(false);
    expect(late.overdue).toBe(true);
    expect(late.minutesInTransit).toBe(90);
  });

  it("una salida que aún no sale no cuenta minutos ni se marca vencida", async () => {
    const [result] = await listWith(trip("BOARDING_CLOSED", null))("d-1", 60);
    expect(result.minutesInTransit).toBeNull();
    expect(result.overdue).toBe(false);
    expect(result.canFinish).toBe(false);
  });

  it("en tránsito se puede terminar como respaldo", async () => {
    const [result] = await listWith(trip("IN_TRANSIT", 5))("d-1", 60);
    expect(result.canFinish).toBe(true);
    expect(result.canReopen).toBe(false);
  });

  it("marca canReopen solo en BOARDING_CLOSED con lugares disponibles", async () => {
    const closedWithSpace = trip("BOARDING_CLOSED", null);
    const closedFull: DockTrip = {
      ...trip("BOARDING_CLOSED", null),
      id: "t-full",
      occupiedSeats: 40,
      passengerCapacity: 40,
    };
    const boarding = trip("BOARDING", null);

    const [rSpace, rFull, rBoarding] = await listWith(
      closedWithSpace,
      closedFull,
      boarding,
    )("d-1", 60);
    expect(rSpace.canReopen).toBe(true);
    expect(rFull.canReopen).toBe(false);
    expect(rBoarding.canReopen).toBe(false);
  });

  it("rechaza un muelle vacío", async () => {
    await expect(listWith()("  ", 60)).rejects.toThrow(DomainError);
  });
});
