import { describe, expect, it, vi } from "vitest";

import { DomainError } from "@/domain/shared/domain-error";

import type { TripDeparture, TripRepository } from "./ports";
import { createCancelSeatReleaseRequest, createRequestSeatRelease } from "./request-seat-release";

const NOW = new Date("2026-12-09T15:00:00.000Z");

function makeDeparture(overrides: Partial<TripDeparture> = {}): TripDeparture {
  return {
    id: "dep-1",
    vesselId: "vessel-1",
    vesselKind: "BOAT",
    driverId: "driver-1",
    originDockId: "dock-1",
    destinationDockId: "dock-2",
    status: "BOARDING_CLOSED",
    occupiedSeats: 18,
    passengerCapacity: 20,
    arrivalConfirmedAt: NOW,
    startRequestedAt: null,
    startRequestedById: null,
    seatReleaseRequestedAt: null,
    seatReleaseRequestedById: null,
    departedAt: null,
    arrivedAt: null,
    ...overrides,
  };
}

function makeRepo(
  dep: TripDeparture | null,
  overrides: Partial<TripRepository> = {},
): TripRepository {
  return {
    findDeparture: vi.fn().mockResolvedValue(dep),
    isDriverAssignedToVessel: vi.fn().mockResolvedValue(true),
    isDriverUsingVessel: vi.fn().mockResolvedValue(true),
    startTripInTx: vi.fn(),
    requestSeatReleaseInTx: vi.fn().mockImplementation(async (params) => ({
      ...dep!,
      seatReleaseRequestedAt: params.requestedAt,
      seatReleaseRequestedById: params.requestedById,
    })),
    clearSeatReleaseRequestInTx: vi.fn().mockImplementation(async () => ({
      ...dep!,
      seatReleaseRequestedAt: null,
      seatReleaseRequestedById: null,
    })),
    ...overrides,
  };
}

describe("createRequestSeatRelease", () => {
  it("envía aviso de asiento libre para lancha en BOARDING_CLOSED con lugares libres", async () => {
    const dep = makeDeparture();
    const repo = makeRepo(dep);
    const requestSeatRelease = createRequestSeatRelease(repo, { now: () => NOW });

    const res = await requestSeatRelease({ departureId: dep.id, driverId: "driver-1" });

    expect(res.seatReleaseRequestedAt).toEqual(NOW);
    expect(repo.requestSeatReleaseInTx).toHaveBeenCalledWith(
      expect.objectContaining({
        departureId: dep.id,
        requestedById: "driver-1",
        audit: expect.objectContaining({ action: "SEAT_RELEASE_REQUESTED" }),
      }),
    );
  });

  it("rechaza transbordador con FERRY_NOT_ALLOWED", async () => {
    const repo = makeRepo(makeDeparture({ vesselKind: "FERRY" }));
    const requestSeatRelease = createRequestSeatRelease(repo, { now: () => NOW });

    await expect(
      requestSeatRelease({ departureId: "dep-1", driverId: "driver-1" }),
    ).rejects.toMatchObject({ code: "FERRY_NOT_ALLOWED" });
  });

  it("rechaza si la salida no está en BOARDING_CLOSED", async () => {
    const repo = makeRepo(makeDeparture({ status: "BOARDING" }));
    const requestSeatRelease = createRequestSeatRelease(repo, { now: () => NOW });

    await expect(
      requestSeatRelease({ departureId: "dep-1", driverId: "driver-1" }),
    ).rejects.toMatchObject({ code: "INVALID_DEPARTURE_STATE" });
  });

  it("rechaza si la lancha está llena", async () => {
    const repo = makeRepo(makeDeparture({ occupiedSeats: 20, passengerCapacity: 20 }));
    const requestSeatRelease = createRequestSeatRelease(repo, { now: () => NOW });

    await expect(
      requestSeatRelease({ departureId: "dep-1", driverId: "driver-1" }),
    ).rejects.toMatchObject({ code: "DEPARTURE_FULL" });
  });

  it("rechaza si el chofer no tiene la embarcación en uso", async () => {
    const repo = makeRepo(makeDeparture(), {
      isDriverUsingVessel: vi.fn().mockResolvedValue(false),
    });
    const requestSeatRelease = createRequestSeatRelease(repo, { now: () => NOW });

    await expect(
      requestSeatRelease({ departureId: "dep-1", driverId: "driver-1" }),
    ).rejects.toMatchObject({ code: "VESSEL_NOT_IN_USE" });
  });

  it("rechaza si ya hay un aviso pendiente", async () => {
    const repo = makeRepo(makeDeparture({ seatReleaseRequestedAt: NOW }));
    const requestSeatRelease = createRequestSeatRelease(repo, { now: () => NOW });

    await expect(
      requestSeatRelease({ departureId: "dep-1", driverId: "driver-1" }),
    ).rejects.toMatchObject({ code: "SEAT_RELEASE_ALREADY_REQUESTED" });
  });
});

describe("createCancelSeatReleaseRequest", () => {
  it("retira un aviso pendiente y registra SEAT_RELEASE_REQUEST_CANCELLED", async () => {
    const dep = makeDeparture({
      seatReleaseRequestedAt: NOW,
      seatReleaseRequestedById: "driver-1",
    });
    const repo = makeRepo(dep);
    const cancel = createCancelSeatReleaseRequest(repo);

    const res = await cancel({ departureId: dep.id, driverId: "driver-1" });

    expect(res.seatReleaseRequestedAt).toBeNull();
    expect(repo.clearSeatReleaseRequestInTx).toHaveBeenCalledWith(
      expect.objectContaining({
        departureId: dep.id,
        audit: expect.objectContaining({ action: "SEAT_RELEASE_REQUEST_CANCELLED" }),
      }),
    );
  });

  it("rechaza si no hay aviso pendiente", async () => {
    const repo = makeRepo(makeDeparture({ seatReleaseRequestedAt: null }));
    const cancel = createCancelSeatReleaseRequest(repo);

    await expect(cancel({ departureId: "dep-1", driverId: "driver-1" })).rejects.toBeInstanceOf(
      DomainError,
    );
  });
});
