import { describe, expect, it, vi } from "vitest";

import { DomainError } from "@/domain/shared/domain-error";

import type { TripDeparture, TripRepository } from "./ports";
import { createCancelQueueExitRequest, createRequestQueueExit } from "./request-queue-exit";

const NOW = new Date("2026-12-10T15:00:00.000Z");

function makeDeparture(overrides: Partial<TripDeparture> = {}): TripDeparture {
  return {
    id: "dep-1",
    vesselId: "vessel-1",
    vesselKind: "BOAT",
    driverId: "driver-1",
    originDockId: "dock-1",
    destinationDockId: "dock-2",
    status: "QUEUED",
    occupiedSeats: 0,
    passengerCapacity: 20,
    arrivalConfirmedAt: NOW,
    startRequestedAt: null,
    startRequestedById: null,
    seatReleaseRequestedAt: null,
    seatReleaseRequestedById: null,
    queueExitRequestedAt: null,
    queueExitRequestedById: null,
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
    requestQueueExitInTx: vi.fn().mockImplementation(async (params) => ({
      ...dep!,
      queueExitRequestedAt: params.requestedAt,
      queueExitRequestedById: params.requestedById,
    })),
    clearQueueExitRequestInTx: vi.fn().mockImplementation(async () => ({
      ...dep!,
      queueExitRequestedAt: null,
      queueExitRequestedById: null,
    })),
    ...overrides,
  };
}

describe("createRequestQueueExit", () => {
  it("envía solicitud de salir de la fila para salida QUEUED con llegada confirmada", async () => {
    const dep = makeDeparture();
    const repo = makeRepo(dep);
    const requestQueueExit = createRequestQueueExit(repo, { now: () => NOW });

    const res = await requestQueueExit({ departureId: dep.id, driverId: "driver-1" });

    expect(res.queueExitRequestedAt).toEqual(NOW);
    expect(repo.requestQueueExitInTx).toHaveBeenCalledWith(
      expect.objectContaining({
        departureId: dep.id,
        requestedById: "driver-1",
        audit: expect.objectContaining({ action: "QUEUE_EXIT_REQUESTED" }),
      }),
    );
  });

  it("permite también transbordadores en fila confirmada", async () => {
    const dep = makeDeparture({ vesselKind: "FERRY" });
    const repo = makeRepo(dep);
    const requestQueueExit = createRequestQueueExit(repo, { now: () => NOW });

    const res = await requestQueueExit({ departureId: dep.id, driverId: "driver-1" });
    expect(res.queueExitRequestedAt).toEqual(NOW);
  });

  it("rechaza si la llegada aún no está confirmada", async () => {
    const repo = makeRepo(makeDeparture({ arrivalConfirmedAt: null }));
    const requestQueueExit = createRequestQueueExit(repo, { now: () => NOW });

    await expect(
      requestQueueExit({ departureId: "dep-1", driverId: "driver-1" }),
    ).rejects.toMatchObject({ code: "ARRIVAL_NOT_CONFIRMED" });
  });

  it("rechaza si la salida no está en QUEUED", async () => {
    const repo = makeRepo(makeDeparture({ status: "BOARDING" }));
    const requestQueueExit = createRequestQueueExit(repo, { now: () => NOW });

    await expect(
      requestQueueExit({ departureId: "dep-1", driverId: "driver-1" }),
    ).rejects.toMatchObject({ code: "INVALID_DEPARTURE_STATE" });
  });

  it("rechaza si el chofer no tiene asignada la embarcación", async () => {
    const repo = makeRepo(makeDeparture(), {
      isDriverAssignedToVessel: vi.fn().mockResolvedValue(false),
    });
    const requestQueueExit = createRequestQueueExit(repo, { now: () => NOW });

    await expect(
      requestQueueExit({ departureId: "dep-1", driverId: "driver-1" }),
    ).rejects.toMatchObject({ code: "VESSEL_ACCESS_DENIED" });
  });

  it("rechaza si el chofer no tiene la embarcación en uso", async () => {
    const repo = makeRepo(makeDeparture(), {
      isDriverUsingVessel: vi.fn().mockResolvedValue(false),
    });
    const requestQueueExit = createRequestQueueExit(repo, { now: () => NOW });

    await expect(
      requestQueueExit({ departureId: "dep-1", driverId: "driver-1" }),
    ).rejects.toMatchObject({ code: "VESSEL_NOT_IN_USE" });
  });

  it("rechaza si ya hay una solicitud pendiente", async () => {
    const repo = makeRepo(makeDeparture({ queueExitRequestedAt: NOW }));
    const requestQueueExit = createRequestQueueExit(repo, { now: () => NOW });

    await expect(
      requestQueueExit({ departureId: "dep-1", driverId: "driver-1" }),
    ).rejects.toMatchObject({ code: "QUEUE_EXIT_ALREADY_REQUESTED" });
  });
});

describe("createCancelQueueExitRequest", () => {
  it("cancela una solicitud pendiente y registra QUEUE_EXIT_REQUEST_CANCELLED", async () => {
    const dep = makeDeparture({
      queueExitRequestedAt: NOW,
      queueExitRequestedById: "driver-1",
    });
    const repo = makeRepo(dep);
    const cancel = createCancelQueueExitRequest(repo);

    const res = await cancel({ departureId: dep.id, driverId: "driver-1" });

    expect(res.queueExitRequestedAt).toBeNull();
    expect(repo.clearQueueExitRequestInTx).toHaveBeenCalledWith(
      expect.objectContaining({
        departureId: dep.id,
        audit: expect.objectContaining({ action: "QUEUE_EXIT_REQUEST_CANCELLED" }),
      }),
    );
  });

  it("rechaza si no hay solicitud pendiente", async () => {
    const repo = makeRepo(makeDeparture({ queueExitRequestedAt: null }));
    const cancel = createCancelQueueExitRequest(repo);

    await expect(cancel({ departureId: "dep-1", driverId: "driver-1" })).rejects.toBeInstanceOf(
      DomainError,
    );
  });
});
