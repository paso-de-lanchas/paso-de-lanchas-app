import { describe, expect, it, vi } from "vitest";
import { createCancelTripStartRequest } from "./cancel-trip-start-request";
import { createRejectTripStart } from "./reject-trip-start";
import { createRequestTripStart } from "./request-trip-start";
import type { TripDeparture, TripRepository } from "./ports";

const now = new Date("2026-12-06T16:00:00.000Z");
const clock = { now: () => now };

function makeDep(overrides?: Partial<TripDeparture>): TripDeparture {
  return {
    id: "dep-1",
    vesselId: "vessel-1",
    vesselKind: "BOAT",
    driverId: "driver-1",
    originDockId: "dock-coa",
    destinationDockId: "dock-val",
    status: "BOARDING",
    occupiedSeats: 18,
    passengerCapacity: 40,
    arrivalConfirmedAt: new Date("2026-12-06T15:30:00.000Z"),
    startRequestedAt: null,
    startRequestedById: null,
    departedAt: null,
    arrivedAt: null,
    ...overrides,
  };
}

function setup(options?: {
  dep?: TripDeparture | null;
  assigned?: boolean;
  serviceOpen?: boolean;
}) {
  const dep = options?.dep !== undefined ? options.dep : makeDep();
  const requestTripStartInTx = vi.fn(async () =>
    makeDep({ startRequestedAt: now, startRequestedById: "driver-1" }),
  );
  const clearTripStartRequestInTx = vi.fn(async () =>
    makeDep({ startRequestedAt: null, startRequestedById: null }),
  );
  const repo: TripRepository = {
    findDeparture: vi.fn(async () => dep),
    isDriverAssignedToVessel: vi.fn(async () => options?.assigned ?? true),
    requestTripStartInTx,
    clearTripStartRequestInTx,
    startTripInTx: vi.fn(),
  };
  const schedule = {
    isServiceOpenAt: vi.fn(async () => ({
      open: options?.serviceOpen ?? true,
      reason: options?.serviceOpen === false ? "Muelle cerrado." : undefined,
    })),
  };

  return {
    repo,
    requestTripStartInTx,
    clearTripStartRequestInTx,
    requestTripStart: createRequestTripStart(repo, clock, schedule),
    cancelTripStartRequest: createCancelTripStartRequest(repo),
    rejectTripStart: createRejectTripStart(repo),
  };
}

describe("requestTripStart, cancelTripStartRequest y rejectTripStart", () => {
  it("el chofer solicita salida cuando está abordando y en horario", async () => {
    const { requestTripStart, requestTripStartInTx } = setup();
    const res = await requestTripStart({ departureId: "dep-1", driverId: "driver-1" });
    expect(res.startRequestedAt).toEqual(now);
    expect(requestTripStartInTx).toHaveBeenCalledWith(
      expect.objectContaining({
        departureId: "dep-1",
        requestedById: "driver-1",
        audit: expect.objectContaining({ action: "TRIP_START_REQUESTED" }),
      }),
    );
  });

  it("rechaza solicitar salida fuera de horario (SERVICE_CLOSED) o si ya hay solicitud", async () => {
    const closed = setup({ serviceOpen: false });
    await expect(
      closed.requestTripStart({ departureId: "dep-1", driverId: "driver-1" }),
    ).rejects.toMatchObject({ code: "SERVICE_CLOSED" });

    const duplicate = setup({
      dep: makeDep({ startRequestedAt: now, startRequestedById: "driver-1" }),
    });
    await expect(
      duplicate.requestTripStart({ departureId: "dep-1", driverId: "driver-1" }),
    ).rejects.toMatchObject({ code: "START_ALREADY_REQUESTED" });
  });

  it("el chofer cancela su solicitud pendiente", async () => {
    const { cancelTripStartRequest, clearTripStartRequestInTx } = setup({
      dep: makeDep({ startRequestedAt: now, startRequestedById: "driver-1" }),
    });
    const res = await cancelTripStartRequest({ departureId: "dep-1", driverId: "driver-1" });
    expect(res.startRequestedAt).toBeNull();
    expect(clearTripStartRequestInTx).toHaveBeenCalledWith(
      expect.objectContaining({
        audit: expect.objectContaining({ action: "TRIP_START_REQUEST_CANCELLED" }),
      }),
    );
  });

  it("el admin del muelle de origen rechaza solicitud con motivo válido y registra bitácora", async () => {
    const { rejectTripStart, clearTripStartRequestInTx } = setup({
      dep: makeDep({ startRequestedAt: now, startRequestedById: "driver-1" }),
    });

    await expect(
      rejectTripStart({
        departureId: "dep-1",
        reason: "No",
        actor: { userId: "admin-1", dockId: "dock-coa" },
      }),
    ).rejects.toMatchObject({ code: "INVALID_REJECT_START_INPUT" });

    await expect(
      rejectTripStart({
        departureId: "dep-1",
        reason: "Faltan pasajeros por bajar de la taquilla",
        actor: { userId: "admin-2", dockId: "dock-val" },
      }),
    ).rejects.toMatchObject({ code: "DOCK_ACCESS_DENIED" });

    const res = await rejectTripStart({
      departureId: "dep-1",
      reason: "Faltan pasajeros por abordar en taquilla",
      actor: { userId: "admin-1", dockId: "dock-coa" },
    });
    expect(res.startRequestedAt).toBeNull();
    expect(clearTripStartRequestInTx).toHaveBeenCalledWith(
      expect.objectContaining({
        audit: expect.objectContaining({
          action: "TRIP_START_REJECTED",
          details: expect.objectContaining({
            reason: "Faltan pasajeros por abordar en taquilla",
          }),
        }),
      }),
    );
  });
});
