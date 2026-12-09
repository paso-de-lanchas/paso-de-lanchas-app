import { describe, expect, it, vi } from "vitest";

import type { Clock } from "@/application/shared/ports";
import { assessReopenBoarding } from "@/domain/departures/reopen-boarding";
import { DomainError } from "@/domain/shared/domain-error";

import type { DepartureRecord, DepartureRepository, ReopenBoardingResult } from "./ports";
import { createReopenBoarding } from "./reopen-boarding";

const DEP_ID = "11111111-1111-4111-8111-111111111111";
const DOCK_COA_ID = "22222222-2222-4222-8222-222222222222";
const DOCK_VAL_ID = "33333333-3333-4333-8333-333333333333";
const ADMIN_ID = "44444444-4444-4444-8444-444444444444";
const VESSEL_ID = "55555555-5555-4555-8555-555555555555";

const fixedClock: Clock = {
  now: () => new Date("2026-12-09T16:00:00.000Z"),
};

function makeDeparture(overrides: Partial<DepartureRecord> = {}): DepartureRecord {
  return {
    id: overrides.id ?? DEP_ID,
    vesselId: overrides.vesselId ?? VESSEL_ID,
    vesselKind: overrides.vesselKind ?? "BOAT",
    driverId: overrides.driverId ?? null,
    originDockId: overrides.originDockId ?? DOCK_COA_ID,
    destinationDockId: overrides.destinationDockId ?? DOCK_VAL_ID,
    status: overrides.status ?? "BOARDING_CLOSED",
    queuePosition: overrides.queuePosition ?? null,
    passengerCapacity: overrides.passengerCapacity ?? 40,
    occupiedSeats: overrides.occupiedSeats ?? 10,
    arrivalConfirmedAt: overrides.arrivalConfirmedAt ?? new Date("2026-12-09T15:00:00.000Z"),
    arrivalConfirmedById: overrides.arrivalConfirmedById ?? ADMIN_ID,
    startRequestedAt: overrides.startRequestedAt ?? null,
    startRequestedById: overrides.startRequestedById ?? null,
    boardingStartedAt: overrides.boardingStartedAt ?? new Date("2026-12-09T15:10:00.000Z"),
    boardingClosedAt: overrides.boardingClosedAt ?? new Date("2026-12-09T15:40:00.000Z"),
    createdAt: overrides.createdAt ?? new Date("2026-12-09T15:00:00.000Z"),
    vehicleCapacities: overrides.vehicleCapacities ?? [],
  };
}

function makeFakeRepo(
  departure: DepartureRecord | null,
  reopenResult?: ReopenBoardingResult,
): {
  repo: DepartureRepository;
  reopenBoardingInTx: ReturnType<typeof vi.fn>;
} {
  const reopenBoardingInTx = vi.fn(
    async (): Promise<ReopenBoardingResult> =>
      reopenResult ?? {
        reopened: makeDeparture({ status: "BOARDING", boardingClosedAt: null }),
        demoted: null,
        demotedVesselCode: null,
      },
  );

  const repo = {
    findDepartureById: vi.fn(async () => departure),
    reopenBoardingInTx,
  } as unknown as DepartureRepository;

  return { repo, reopenBoardingInTx };
}

describe("createReopenBoarding", () => {
  it("rechaza entrada inválida con UUID mal formado", async () => {
    const { repo, reopenBoardingInTx } = makeFakeRepo(makeDeparture());
    const reopen = createReopenBoarding(repo, fixedClock);

    await expect(
      reopen({
        departureId: "no-es-uuid",
        actorUserId: ADMIN_ID,
        actorDockId: DOCK_COA_ID,
      }),
    ).rejects.toMatchObject({ code: "INVALID_REOPEN_BOARDING_INPUT" });

    expect(reopenBoardingInTx).not.toHaveBeenCalled();
  });

  it("rechaza cuando la salida no existe", async () => {
    const { repo } = makeFakeRepo(null);
    const reopen = createReopenBoarding(repo, fixedClock);

    await expect(
      reopen({
        departureId: DEP_ID,
        actorUserId: ADMIN_ID,
        actorDockId: DOCK_COA_ID,
      }),
    ).rejects.toMatchObject({ code: "DEPARTURE_NOT_FOUND" });
  });

  it("rechaza cuando el administrador pertenece a otro muelle o no tiene muelle", async () => {
    const { repo, reopenBoardingInTx } = makeFakeRepo(makeDeparture());
    const reopen = createReopenBoarding(repo, fixedClock);

    await expect(
      reopen({
        departureId: DEP_ID,
        actorUserId: ADMIN_ID,
        actorDockId: DOCK_VAL_ID,
      }),
    ).rejects.toMatchObject({
      code: "DOCK_ACCESS_DENIED",
      message: "Debes tener un muelle asignado y solo puedes operar salidas de tu muelle.",
    });

    await expect(
      reopen({
        departureId: DEP_ID,
        actorUserId: ADMIN_ID,
        actorDockId: null,
      }),
    ).rejects.toMatchObject({ code: "DOCK_ACCESS_DENIED" });

    expect(reopenBoardingInTx).not.toHaveBeenCalled();
  });

  it("rechaza con SERVICE_CLOSED cuando el muelle está fuera de horario", async () => {
    const { repo, reopenBoardingInTx } = makeFakeRepo(makeDeparture());
    const scheduleChecker = {
      isServiceOpenAt: vi.fn(async () => ({
        open: false,
        reason: "Servicio suspendido por mal tiempo.",
      })),
    };
    const reopen = createReopenBoarding(repo, fixedClock, scheduleChecker);

    try {
      await reopen({
        departureId: DEP_ID,
        actorUserId: ADMIN_ID,
        actorDockId: DOCK_COA_ID,
      });
      expect.unreachable("Debió lanzar DomainError");
    } catch (err) {
      expect(err).toBeInstanceOf(DomainError);
      expect((err as DomainError).code).toBe("SERVICE_CLOSED");
      expect((err as DomainError).message).toBe("Servicio suspendido por mal tiempo.");
    }

    expect(scheduleChecker.isServiceOpenAt).toHaveBeenCalledWith(DOCK_COA_ID, fixedClock.now());
    expect(reopenBoardingInTx).not.toHaveBeenCalled();
  });

  it("delega correctamente en reopenBoardingInTx en el caso feliz", async () => {
    const expected: ReopenBoardingResult = {
      reopened: makeDeparture({ status: "BOARDING", boardingClosedAt: null }),
      demoted: makeDeparture({
        id: "66666666-6666-4666-8666-666666666666",
        status: "QUEUED",
        queuePosition: 1,
        boardingStartedAt: null,
      }),
      demotedVesselCode: "L-02",
    };
    const { repo, reopenBoardingInTx } = makeFakeRepo(makeDeparture(), expected);
    const scheduleChecker = {
      isServiceOpenAt: vi.fn(async () => ({ open: true, reason: null })),
    };
    const reopen = createReopenBoarding(repo, fixedClock, scheduleChecker);

    const result = await reopen({
      departureId: DEP_ID,
      actorUserId: ADMIN_ID,
      actorDockId: DOCK_COA_ID,
    });

    expect(result).toEqual(expected);
    expect(reopenBoardingInTx).toHaveBeenCalledTimes(1);
    expect(reopenBoardingInTx).toHaveBeenCalledWith({
      departureId: DEP_ID,
      dockId: DOCK_COA_ID,
      actorUserId: ADMIN_ID,
      reopenedAt: fixedClock.now(),
      assess: assessReopenBoarding,
    });
  });
});
