import { describe, expect, it, vi } from "vitest";

import type { Clock } from "@/application/shared/ports";
import type { DepartureStatus } from "@/domain/departures/departure-state";
import { DomainError } from "@/domain/shared/domain-error";

import type { TripDeparture, TripRepository } from "./ports";
import { createStartTrip } from "./start-trip";

const clock: Clock = { now: () => new Date("2026-12-06T15:00:00.000Z") };

function departure(
  status: DepartureStatus,
  startRequestedAt: Date | null = new Date("2026-12-06T14:58:00.000Z"),
): TripDeparture {
  return {
    id: "dep-1",
    vesselId: "vessel-1",
    vesselKind: "BOAT",
    driverId: "driver-1",
    originDockId: "dock-coa",
    destinationDockId: "dock-val",
    status,
    occupiedSeats: 10,
    passengerCapacity: 40,
    arrivalConfirmedAt: new Date("2026-12-06T14:30:00.000Z"),
    startRequestedAt,
    startRequestedById: startRequestedAt ? "driver-1" : null,
    departedAt: null,
    arrivedAt: null,
  };
}

function setup(
  status: DepartureStatus,
  options: { startRequestedAt?: Date | null; serviceOpen?: boolean } = {},
) {
  const reqAt =
    options.startRequestedAt === undefined
      ? new Date("2026-12-06T14:58:00.000Z")
      : options.startRequestedAt;
  const repo: TripRepository = {
    findDeparture: vi.fn(async () => departure(status, reqAt)),
    isDriverAssignedToVessel: vi.fn(async () => true),
    startTripInTx: vi.fn(async () => ({
      ...departure("IN_TRANSIT", reqAt),
      departedAt: clock.now(),
    })),
  };
  const scheduleChecker =
    options.serviceOpen === undefined
      ? undefined
      : {
          isServiceOpenAt: vi.fn(async () => ({
            open: options.serviceOpen!,
            reason: options.serviceOpen ? undefined : "Fuera de horario.",
          })),
        };
  return { repo, startTrip: createStartTrip(repo, clock, scheduleChecker) };
}

const admin = { userId: "admin-1", role: "ADMIN" as const, dockId: "dock-coa" };

describe("startTrip (confirmar salida del admin)", () => {
  it("desde BOARDING_CLOSED con solicitud del chofer pasa a IN_TRANSIT sin cerrar abordaje", async () => {
    const { repo, startTrip } = setup("BOARDING_CLOSED");
    await startTrip({ departureId: "dep-1", actor: admin });
    expect(repo.startTripInTx).toHaveBeenCalledWith(
      expect.objectContaining({
        fromStatus: "BOARDING_CLOSED",
        closedBoardingAt: null,
        startedById: "admin-1",
        audit: expect.objectContaining({
          action: "TRIP_STARTED",
          details: expect.objectContaining({
            requestedBy: "driver-1",
            confirmedBy: "admin-1",
          }),
        }),
      }),
    );
  });

  it("desde BOARDING cierra el abordaje en la misma operación", async () => {
    const { repo, startTrip } = setup("BOARDING");
    await startTrip({ departureId: "dep-1", actor: admin });
    expect(repo.startTripInTx).toHaveBeenCalledWith(
      expect.objectContaining({ fromStatus: "BOARDING", closedBoardingAt: clock.now() }),
    );
  });

  it("rechaza con START_NOT_REQUESTED si el chofer no ha solicitado salida", async () => {
    const { repo, startTrip } = setup("BOARDING", { startRequestedAt: null });
    await expect(startTrip({ departureId: "dep-1", actor: admin })).rejects.toMatchObject({
      code: "START_NOT_REQUESTED",
    });
    expect(repo.startTripInTx).not.toHaveBeenCalled();
  });

  it("rechaza con SERVICE_CLOSED si el muelle está cerrado", async () => {
    const { repo, startTrip } = setup("BOARDING", { serviceOpen: false });
    await expect(startTrip({ departureId: "dep-1", actor: admin })).rejects.toMatchObject({
      code: "SERVICE_CLOSED",
    });
    expect(repo.startTripInTx).not.toHaveBeenCalled();
  });

  it.each(["QUEUED", "IN_TRANSIT", "FINISHED", "CANCELLED"] as const)(
    "rechaza confirmar salida desde %s",
    async (status) => {
      const { repo, startTrip } = setup(status);
      await expect(startTrip({ departureId: "dep-1", actor: admin })).rejects.toThrow(DomainError);
      expect(repo.startTripInTx).not.toHaveBeenCalled();
    },
  );

  it("rechaza al admin de otro muelle o sin muelle", async () => {
    const { startTrip } = setup("BOARDING_CLOSED");
    await expect(
      startTrip({ departureId: "dep-1", actor: { ...admin, dockId: "dock-val" } }),
    ).rejects.toMatchObject({ code: "DOCK_ACCESS_DENIED" });
    await expect(
      startTrip({ departureId: "dep-1", actor: { ...admin, dockId: null } }),
    ).rejects.toMatchObject({ code: "DOCK_ACCESS_DENIED" });
  });

  it("rechaza una salida que no existe", async () => {
    const { repo, startTrip } = setup("BOARDING_CLOSED");
    vi.mocked(repo.findDeparture).mockResolvedValueOnce(null);
    await expect(startTrip({ departureId: "x", actor: admin })).rejects.toThrow(DomainError);
  });
});
