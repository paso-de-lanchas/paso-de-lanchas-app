import { describe, expect, it, vi } from "vitest";

import type { Clock } from "@/application/shared/ports";
import type { DepartureStatus } from "@/domain/departures/departure-state";
import { DomainError } from "@/domain/shared/domain-error";

import type { TripDeparture, TripRepository } from "./ports";
import { createStartTrip } from "./start-trip";

const clock: Clock = { now: () => new Date("2026-11-28T15:00:00.000Z") };

function departure(status: DepartureStatus): TripDeparture {
  return {
    id: "dep-1",
    vesselId: "vessel-1",
    driverId: "driver-1",
    originDockId: "dock-coa",
    destinationDockId: "dock-val",
    status,
    occupiedSeats: 10,
    passengerCapacity: 40,
    departedAt: null,
    arrivedAt: null,
  };
}

function setup(status: DepartureStatus, assigned = true) {
  const repo: TripRepository = {
    findDeparture: vi.fn(async () => departure(status)),
    isDriverAssignedToVessel: vi.fn(async () => assigned),
    startTripInTx: vi.fn(async () => ({ ...departure("IN_TRANSIT"), departedAt: clock.now() })),
  };
  return { repo, startTrip: createStartTrip(repo, clock) };
}

const driver = { userId: "driver-1", role: "DRIVER" as const };
const admin = { userId: "admin-1", role: "ADMIN" as const, dockId: "dock-coa" };

describe("startTrip", () => {
  it("desde BOARDING_CLOSED pasa a IN_TRANSIT sin cerrar abordaje", async () => {
    const { repo, startTrip } = setup("BOARDING_CLOSED");
    await startTrip({ departureId: "dep-1", actor: driver });
    expect(repo.startTripInTx).toHaveBeenCalledWith(
      expect.objectContaining({
        fromStatus: "BOARDING_CLOSED",
        closedBoardingAt: null,
        startedById: "driver-1",
      }),
    );
  });

  it("desde BOARDING cierra el abordaje en la misma operación", async () => {
    const { repo, startTrip } = setup("BOARDING");
    await startTrip({ departureId: "dep-1", actor: driver });
    expect(repo.startTripInTx).toHaveBeenCalledWith(
      expect.objectContaining({ fromStatus: "BOARDING", closedBoardingAt: clock.now() }),
    );
  });

  it.each(["QUEUED", "IN_TRANSIT", "FINISHED", "CANCELLED"] as const)(
    "rechaza iniciar desde %s",
    async (status) => {
      const { repo, startTrip } = setup(status);
      await expect(startTrip({ departureId: "dep-1", actor: driver })).rejects.toThrow(DomainError);
      expect(repo.startTripInTx).not.toHaveBeenCalled();
    },
  );

  it("rechaza al chofer que no tiene asignada la embarcación", async () => {
    const { repo, startTrip } = setup("BOARDING_CLOSED", false);
    await expect(startTrip({ departureId: "dep-1", actor: driver })).rejects.toThrow(DomainError);
    expect(repo.startTripInTx).not.toHaveBeenCalled();
  });

  it("el admin de su muelle puede iniciar como respaldo y queda en la bitácora", async () => {
    const { repo, startTrip } = setup("BOARDING_CLOSED");
    await startTrip({ departureId: "dep-1", actor: admin });
    expect(repo.startTripInTx).toHaveBeenCalledWith(
      expect.objectContaining({
        startedById: "admin-1",
        audit: expect.objectContaining({ details: expect.objectContaining({ role: "ADMIN" }) }),
      }),
    );
  });

  it("rechaza al admin de otro muelle o sin muelle", async () => {
    const { startTrip } = setup("BOARDING_CLOSED");
    await expect(
      startTrip({ departureId: "dep-1", actor: { ...admin, dockId: "dock-val" } }),
    ).rejects.toThrow(DomainError);
    await expect(
      startTrip({ departureId: "dep-1", actor: { ...admin, dockId: null } }),
    ).rejects.toThrow(DomainError);
  });

  it("rechaza una salida que no existe", async () => {
    const { repo, startTrip } = setup("BOARDING_CLOSED");
    vi.mocked(repo.findDeparture).mockResolvedValueOnce(null);
    await expect(startTrip({ departureId: "x", actor: driver })).rejects.toThrow(DomainError);
  });
});
