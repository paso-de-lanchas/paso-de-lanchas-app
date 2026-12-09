import { describe, expect, it, vi } from "vitest";

import type { DepartureRecord, DepartureRepository } from "./ports";
import { createConfirmSeatRelease, createRejectSeatRelease } from "./respond-seat-release";

const DEP_ID = "11111111-1111-4111-8111-111111111111";
const ADMIN_ID = "22222222-2222-4222-8222-222222222222";
const DOCK_ID = "33333333-3333-4333-8333-333333333333";
const OTHER_DOCK_ID = "44444444-4444-4444-8444-444444444444";
const DRIVER_ID = "55555555-5555-4555-8555-555555555555";
const NOW = new Date("2026-12-09T15:00:00.000Z");

function makeDeparture(overrides: Partial<DepartureRecord> = {}): DepartureRecord {
  return {
    id: DEP_ID,
    vesselId: "vessel-1",
    vesselKind: "BOAT",
    driverId: DRIVER_ID,
    originDockId: DOCK_ID,
    destinationDockId: OTHER_DOCK_ID,
    status: "BOARDING_CLOSED",
    queuePosition: null,
    passengerCapacity: 20,
    occupiedSeats: 18,
    arrivalConfirmedAt: NOW,
    arrivalConfirmedById: ADMIN_ID,
    startRequestedAt: null,
    startRequestedById: null,
    seatReleaseRequestedAt: NOW,
    seatReleaseRequestedById: DRIVER_ID,
    boardingStartedAt: NOW,
    boardingClosedAt: NOW,
    createdAt: NOW,
    vehicleCapacities: [],
    ...overrides,
  };
}

function makeRepo(dep: DepartureRecord | null): DepartureRepository {
  return {
    findDepartureById: vi.fn().mockResolvedValue(dep),
    reopenBoardingInTx: vi.fn().mockResolvedValue({
      reopened: { ...dep!, status: "BOARDING", seatReleaseRequestedAt: null },
      demoted: null,
      demotedVesselCode: null,
    }),
    rejectSeatReleaseInTx: vi.fn().mockResolvedValue({
      ...dep!,
      seatReleaseRequestedAt: null,
      seatReleaseRequestedById: null,
    }),
  } as unknown as DepartureRepository;
}

describe("createConfirmSeatRelease", () => {
  it("confirma el aviso llamando a reopenBoardingInTx con confirmSeatRelease: true", async () => {
    const dep = makeDeparture();
    const repo = makeRepo(dep);
    const confirm = createConfirmSeatRelease(repo, { now: () => NOW });

    const result = await confirm({
      departureId: DEP_ID,
      actorUserId: ADMIN_ID,
      actorDockId: DOCK_ID,
    });

    expect(result.reopened.status).toBe("BOARDING");
    expect(repo.reopenBoardingInTx).toHaveBeenCalledWith(
      expect.objectContaining({
        departureId: DEP_ID,
        dockId: DOCK_ID,
        actorUserId: ADMIN_ID,
        confirmSeatRelease: true,
      }),
    );
  });

  it("rechaza si el admin pertenece a otro muelle", async () => {
    const repo = makeRepo(makeDeparture());
    const confirm = createConfirmSeatRelease(repo, { now: () => NOW });

    await expect(
      confirm({ departureId: DEP_ID, actorUserId: ADMIN_ID, actorDockId: OTHER_DOCK_ID }),
    ).rejects.toMatchObject({ code: "DOCK_ACCESS_DENIED" });
  });

  it("rechaza si no hay aviso pendiente", async () => {
    const repo = makeRepo(makeDeparture({ seatReleaseRequestedAt: null }));
    const confirm = createConfirmSeatRelease(repo, { now: () => NOW });

    await expect(
      confirm({ departureId: DEP_ID, actorUserId: ADMIN_ID, actorDockId: DOCK_ID }),
    ).rejects.toMatchObject({ code: "SEAT_RELEASE_NOT_REQUESTED" });
  });

  it("rechaza si el muelle está cerrado", async () => {
    const repo = makeRepo(makeDeparture());
    const confirm = createConfirmSeatRelease(
      repo,
      { now: () => NOW },
      {
        isServiceOpenAt: vi.fn().mockResolvedValue({ open: false, reason: "Fuera de horario" }),
      },
    );

    await expect(
      confirm({ departureId: DEP_ID, actorUserId: ADMIN_ID, actorDockId: DOCK_ID }),
    ).rejects.toMatchObject({ code: "SERVICE_CLOSED" });
  });
});

describe("createRejectSeatRelease", () => {
  it("rechaza con motivo válido y limpia el aviso", async () => {
    const dep = makeDeparture();
    const repo = makeRepo(dep);
    const reject = createRejectSeatRelease(repo, { now: () => NOW });

    const res = await reject({
      departureId: DEP_ID,
      reason: "La siguiente lancha ya tiene pasajeros",
      actorUserId: ADMIN_ID,
      actorDockId: DOCK_ID,
    });

    expect(res.seatReleaseRequestedAt).toBeNull();
    expect(repo.rejectSeatReleaseInTx).toHaveBeenCalledWith(
      expect.objectContaining({
        departureId: DEP_ID,
        reason: "La siguiente lancha ya tiene pasajeros",
      }),
    );
  });

  it("rechaza motivos demasiado cortos (< 3 caracteres)", async () => {
    const repo = makeRepo(makeDeparture());
    const reject = createRejectSeatRelease(repo, { now: () => NOW });

    await expect(
      reject({
        departureId: DEP_ID,
        reason: "No",
        actorUserId: ADMIN_ID,
        actorDockId: DOCK_ID,
      }),
    ).rejects.toMatchObject({ code: "INVALID_SEAT_RELEASE_INPUT" });
  });
});
