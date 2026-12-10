import { describe, expect, it, vi } from "vitest";

import type { DepartureRecord, DepartureRepository } from "./ports";
import { createConfirmQueueExit, createRejectQueueExit } from "./respond-queue-exit";

const DEP_ID = "11111111-1111-4111-8111-111111111111";
const ADMIN_ID = "22222222-2222-4222-8222-222222222222";
const DOCK_ID = "33333333-3333-4333-8333-333333333333";
const OTHER_DOCK_ID = "44444444-4444-4444-8444-444444444444";
const DRIVER_ID = "55555555-5555-4555-8555-555555555555";
const NOW = new Date("2026-12-10T15:00:00.000Z");

function makeDeparture(overrides: Partial<DepartureRecord> = {}): DepartureRecord {
  return {
    id: DEP_ID,
    vesselId: "vessel-1",
    vesselKind: "BOAT",
    driverId: DRIVER_ID,
    originDockId: DOCK_ID,
    destinationDockId: OTHER_DOCK_ID,
    status: "QUEUED",
    queuePosition: 1,
    passengerCapacity: 20,
    occupiedSeats: 0,
    arrivalConfirmedAt: NOW,
    arrivalConfirmedById: ADMIN_ID,
    startRequestedAt: null,
    startRequestedById: null,
    seatReleaseRequestedAt: null,
    seatReleaseRequestedById: null,
    queueExitRequestedAt: NOW,
    queueExitRequestedById: DRIVER_ID,
    boardingStartedAt: null,
    boardingClosedAt: null,
    createdAt: NOW,
    vehicleCapacities: [],
    ...overrides,
  };
}

function makeRepo(dep: DepartureRecord | null): DepartureRepository {
  return {
    findDepartureById: vi.fn().mockResolvedValue(dep),
    confirmQueueExitInTx: vi.fn().mockResolvedValue({
      departure: {
        ...dep!,
        status: "CANCELLED",
        queuePosition: null,
        cancelReason: "El chofer salió de la fila",
        queueExitRequestedAt: null,
        queueExitRequestedById: null,
      },
      cancelledBoardingsCount: 0,
      refundedBalanceCount: 0,
      totalRefundedBalance: "0.00",
      notifications: [],
    }),
    rejectQueueExitInTx: vi.fn().mockResolvedValue({
      ...dep!,
      queueExitRequestedAt: null,
      queueExitRequestedById: null,
    }),
  } as unknown as DepartureRepository;
}

describe("createConfirmQueueExit", () => {
  it("confirma la solicitud llamando a confirmQueueExitInTx", async () => {
    const dep = makeDeparture();
    const repo = makeRepo(dep);
    const confirm = createConfirmQueueExit(repo, { now: () => NOW });

    const result = await confirm({
      departureId: DEP_ID,
      actorUserId: ADMIN_ID,
      actorDockId: DOCK_ID,
    });

    expect(result.departure.status).toBe("CANCELLED");
    expect(repo.confirmQueueExitInTx).toHaveBeenCalledWith({
      departureId: DEP_ID,
      dockId: DOCK_ID,
      actorUserId: ADMIN_ID,
      confirmedAt: NOW,
    });
  });

  it("rechaza si el admin pertenece a otro muelle", async () => {
    const repo = makeRepo(makeDeparture());
    const confirm = createConfirmQueueExit(repo, { now: () => NOW });

    await expect(
      confirm({ departureId: DEP_ID, actorUserId: ADMIN_ID, actorDockId: OTHER_DOCK_ID }),
    ).rejects.toMatchObject({ code: "DOCK_ACCESS_DENIED" });
  });

  it("rechaza si no hay solicitud pendiente", async () => {
    const repo = makeRepo(makeDeparture({ queueExitRequestedAt: null }));
    const confirm = createConfirmQueueExit(repo, { now: () => NOW });

    await expect(
      confirm({ departureId: DEP_ID, actorUserId: ADMIN_ID, actorDockId: DOCK_ID }),
    ).rejects.toMatchObject({ code: "QUEUE_EXIT_NOT_REQUESTED" });
  });

  it("rechaza si la salida ya no está en QUEUED", async () => {
    const repo = makeRepo(makeDeparture({ status: "BOARDING" }));
    const confirm = createConfirmQueueExit(repo, { now: () => NOW });

    await expect(
      confirm({ departureId: DEP_ID, actorUserId: ADMIN_ID, actorDockId: DOCK_ID }),
    ).rejects.toMatchObject({ code: "INVALID_DEPARTURE_STATE" });
  });

  it("rechaza si la llegada aún no está confirmada", async () => {
    const repo = makeRepo(makeDeparture({ arrivalConfirmedAt: null }));
    const confirm = createConfirmQueueExit(repo, { now: () => NOW });

    await expect(
      confirm({ departureId: DEP_ID, actorUserId: ADMIN_ID, actorDockId: DOCK_ID }),
    ).rejects.toMatchObject({ code: "ARRIVAL_NOT_CONFIRMED" });
  });
});

describe("createRejectQueueExit", () => {
  it("rechaza con motivo válido y limpia la solicitud", async () => {
    const dep = makeDeparture();
    const repo = makeRepo(dep);
    const reject = createRejectQueueExit(repo, { now: () => NOW });

    const res = await reject({
      departureId: DEP_ID,
      reason: "Eres la única lancha disponible en fila",
      actorUserId: ADMIN_ID,
      actorDockId: DOCK_ID,
    });

    expect(res.queueExitRequestedAt).toBeNull();
    expect(repo.rejectQueueExitInTx).toHaveBeenCalledWith(
      expect.objectContaining({
        departureId: DEP_ID,
        reason: "Eres la única lancha disponible en fila",
      }),
    );
  });

  it("rechaza motivos demasiado cortos (< 3 caracteres)", async () => {
    const repo = makeRepo(makeDeparture());
    const reject = createRejectQueueExit(repo, { now: () => NOW });

    await expect(
      reject({
        departureId: DEP_ID,
        reason: "No",
        actorUserId: ADMIN_ID,
        actorDockId: DOCK_ID,
      }),
    ).rejects.toMatchObject({ code: "INVALID_QUEUE_EXIT_INPUT" });
  });

  it("rechaza si el admin pertenece a otro muelle", async () => {
    const repo = makeRepo(makeDeparture());
    const reject = createRejectQueueExit(repo, { now: () => NOW });

    await expect(
      reject({
        departureId: DEP_ID,
        reason: "Motivo válido",
        actorUserId: ADMIN_ID,
        actorDockId: OTHER_DOCK_ID,
      }),
    ).rejects.toMatchObject({ code: "DOCK_ACCESS_DENIED" });
  });
});
