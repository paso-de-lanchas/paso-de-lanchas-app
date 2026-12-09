import { describe, expect, it, vi } from "vitest";
import { DomainError } from "@/domain/shared/domain-error";
import { createCancelDeparture } from "./cancel-departure";
import { createReturnDeparture } from "./create-return-departure";
import { createListDepartureBoardings } from "./list-departure-boardings";
import type { DepartureRecord, DepartureRepository } from "./ports";

function makeDeparture(overrides: Partial<DepartureRecord> = {}): DepartureRecord {
  return {
    id: "dep-1",
    vesselId: "ves-1",
    vesselKind: "BOAT",
    arrivalConfirmedAt: new Date("2026-11-24T09:50:00.000Z"),
    arrivalConfirmedById: "adm-1",
    startRequestedAt: null,
    startRequestedById: null,
    driverId: "drv-1",
    originDockId: "dock-coa",
    destinationDockId: "dock-val",
    status: "BOARDING",
    queuePosition: null,
    passengerCapacity: 40,
    occupiedSeats: 2,
    returnOfId: null,
    cancelReason: null,
    boardingStartedAt: new Date("2026-11-24T10:00:00.000Z"),
    boardingClosedAt: null,
    createdAt: new Date("2026-11-24T09:50:00.000Z"),
    vehicleCapacities: [{ space: "CAR", capacity: 5, occupied: 0 }],
    ...overrides,
  };
}

function makeRepo(overrides: Partial<DepartureRepository> = {}): DepartureRepository {
  const baseDeparture = makeDeparture();
  const queuedNext = makeDeparture({
    id: "dep-queued-2",
    vesselId: "ves-2",
    status: "QUEUED",
    queuePosition: 1,
  });

  const recordCashRefund = vi.fn().mockResolvedValue(undefined);
  const creditWalletRefund = vi.fn().mockResolvedValue(undefined);
  const createNotification = vi.fn().mockResolvedValue(true);
  const markBoardingCancelled = vi.fn().mockResolvedValue(undefined);

  const unitOfWork: DepartureRepository["unitOfWork"] = {
    run: async (work) => work({}),
    lockDepartureForUpdate: vi.fn().mockResolvedValue(baseDeparture),
    markDepartureCancelled: vi.fn().mockResolvedValue({
      ...baseDeparture,
      status: "CANCELLED",
      cancelReason: "Falla mecánica",
    }),
    cancelOtherActiveDeparturesForVessel: vi.fn().mockResolvedValue(0),
    listBoardingsForDeparture: vi.fn().mockResolvedValue([
      {
        id: "brd-1",
        departureId: "dep-1",
        saleId: "sale-1",
        saleChannel: "QR_BALANCE",
        passengerId: "user-1",
        seatNumber: 1,
        amountCharged: "7.00",
        status: "BOARDED",
      },
      {
        id: "brd-2",
        departureId: "dep-1",
        saleId: "sale-2",
        saleChannel: "TICKET_OFFICE",
        passengerId: null,
        seatNumber: 2,
        amountCharged: "7.00",
        status: "BOARDED",
      },
    ]),
    markBoardingCancelled,
    creditWalletRefund,
    recordCashRefund,
    createNotification,
    markDepartureFinished: vi.fn().mockResolvedValue({
      ...baseDeparture,
      status: "IN_TRANSIT",
    }),
    lockDockQueue: vi
      .fn()
      .mockResolvedValue({ hasBoarding: true, queuedCount: 0, maxQueuePosition: 0 }),
    startQueueHead: vi.fn().mockResolvedValue(null),
    recordAudit: vi.fn().mockResolvedValue(undefined),
    createReturnQueuedDeparture: vi.fn().mockResolvedValue(
      makeDeparture({
        id: "dep-return-1",
        originDockId: "dock-val",
        destinationDockId: "dock-coa",
        status: "QUEUED",
        queuePosition: 1,
        returnOfId: "dep-1",
        occupiedSeats: 0,
      }),
    ),
  };

  return {
    findDockById: vi.fn().mockResolvedValue({ id: "dock-coa", code: "COA", name: "Coatzacoalcos" }),
    listDocks: vi.fn().mockResolvedValue([]),
    findEligibleVessel: vi.fn().mockResolvedValue(null),
    listEligibleVessels: vi.fn().mockResolvedValue([]),
    listDeparturesByDock: vi.fn().mockResolvedValue([queuedNext]),
    findActiveDepartureByVessel: vi.fn().mockResolvedValue(null),
    findDepartureById: vi.fn().mockResolvedValue(baseDeparture),
    findActiveBoardingByDock: vi.fn().mockResolvedValue(null),
    createDeparture: vi.fn(),
    enqueueDepartureInTx: vi.fn().mockResolvedValue(queuedNext),
    updateDepartureStatus: vi.fn().mockResolvedValue({
      ...queuedNext,
      status: "BOARDING",
      queuePosition: null,
    }),
    startNextBoardingInTx: vi.fn().mockResolvedValue({
      ...queuedNext,
      status: "BOARDING",
      queuePosition: null,
    }),
    applyQueuePositions: vi.fn().mockResolvedValue(undefined),
    listWaitlistByDock: vi.fn().mockResolvedValue([]),
    createWaitlistEntry: vi.fn(),
    unitOfWork,
    ...overrides,
  };
}

describe("cancelDeparture, createReturnDeparture y listDepartureBoardings (#46)", () => {
  const clock = { now: () => new Date("2026-11-24T10:15:00.000Z") };

  it("cancela salida BOARDING, reembolsa monedero, registra efectivo y pasa siguiente a BOARDING", async () => {
    const repo = makeRepo();
    const audit = { log: vi.fn().mockResolvedValue(undefined) };
    const cancelDeparture = createCancelDeparture(repo, clock, audit);

    const res = await cancelDeparture({
      departureId: "dep-1",
      cancelReason: "Falla mecánica",
      actorUserId: "admin-1",
      actorDockId: "dock-coa",
    });

    expect(res.departure.status).toBe("CANCELLED");
    expect(res.cancelledBoardingsCount).toBe(2);
    expect(res.refundedBalanceCount).toBe(1);
    expect(res.totalRefundedBalance).toBe("7.00");
    expect(res.cashRefundsReady).toEqual([
      { boardingId: "brd-2", saleId: "sale-2", seatNumber: 2, amount: "7.00" },
    ]);
    expect(repo.unitOfWork.recordCashRefund).toHaveBeenCalledTimes(1);
    expect(res.notifiedPassengersCount).toBe(1);
    expect(res.notifications).toEqual([
      {
        userId: "user-1",
        draft: {
          type: "DEPARTURE_CANCELLED",
          title: "Salida cancelada",
          body: "Salida cancelada (Falla mecánica). Se reembolsaron $7.00 a tu monedero.",
        },
      },
    ]);
    expect(res.nextBoarding?.id).toBe("dep-queued-2");
    expect(res.nextBoarding?.status).toBe("BOARDING");
    expect(audit.log).toHaveBeenCalled();
  });

  it("no devuelve notificaciones para pasajeros con notificaciones desactivadas", async () => {
    const repo = makeRepo();
    vi.mocked(repo.unitOfWork.createNotification).mockResolvedValue(false);
    const audit = { log: vi.fn().mockResolvedValue(undefined) };
    const cancelDeparture = createCancelDeparture(repo, clock, audit);

    const res = await cancelDeparture({
      departureId: "dep-1",
      cancelReason: "Falla mecánica",
      actorUserId: "admin-1",
      actorDockId: "dock-coa",
    });

    expect(res.refundedBalanceCount).toBe(1);
    expect(res.notifiedPassengersCount).toBe(0);
    expect(res.notifications).toEqual([]);
  });

  it("exige motivo obligatorio al cancelar", async () => {
    const repo = makeRepo();
    const audit = { log: vi.fn().mockResolvedValue(undefined) };
    const cancelDeparture = createCancelDeparture(repo, clock, audit);

    await expect(
      cancelDeparture({
        departureId: "dep-1",
        cancelReason: "   ",
        actorUserId: "admin-1",
        actorDockId: "dock-coa",
      }),
    ).rejects.toThrow(DomainError);
  });

  it("rechaza cancelar, crear retorno o listar abordajes sin muelle asignado", async () => {
    const repo = makeRepo();
    const audit = { log: vi.fn().mockResolvedValue(undefined) };
    const cancelDeparture = createCancelDeparture(repo, clock, audit);
    const returnDeparture = createReturnDeparture(repo, clock);
    const listBoardings = createListDepartureBoardings(repo);

    await expect(
      cancelDeparture({
        departureId: "dep-1",
        cancelReason: "Clima",
        actorUserId: "admin-1",
        actorDockId: null,
      }),
    ).rejects.toThrow(DomainError);

    await expect(
      returnDeparture({
        departureId: "dep-1",
        actorUserId: "admin-1",
        actorDockId: null,
      }),
    ).rejects.toThrow(DomainError);

    await expect(
      listBoardings({
        departureId: "dep-1",
        actorDockId: null,
      }),
    ).rejects.toThrow(DomainError);
  });

  it("crea salida de retorno en cola dentro de unitOfWork", async () => {
    const repo = makeRepo({
      findDepartureById: vi.fn().mockResolvedValue(
        makeDeparture({
          status: "IN_TRANSIT",
          occupiedSeats: 12,
        }),
      ),
    });
    const returnDeparture = createReturnDeparture(repo, clock);

    const res = await returnDeparture({
      departureId: "dep-1",
      actorUserId: "admin-1",
      actorDockId: "dock-val",
    });

    expect(repo.unitOfWork.markDepartureFinished).toHaveBeenCalledTimes(1);
    expect(repo.unitOfWork.createReturnQueuedDeparture).toHaveBeenCalledTimes(1);
    expect(res.returnDeparture.originDockId).toBe("dock-val");
    expect(res.returnDeparture.destinationDockId).toBe("dock-coa");
    expect(res.returnDeparture.status).toBe("QUEUED");
    expect(repo.unitOfWork.recordAudit).toHaveBeenCalledTimes(1);
  });

  it("al cancelar deja la embarcación sin salidas activas en ningún muelle y no crea ninguna salida nueva", async () => {
    const repo = makeRepo();
    const audit = { log: vi.fn().mockResolvedValue(undefined) };
    const cancelDeparture = createCancelDeparture(repo, clock, audit);

    const res = await cancelDeparture({
      departureId: "dep-1",
      cancelReason: "Falla en bomba de achique",
      actorUserId: "admin-1",
      actorDockId: "dock-coa",
    });

    expect(res.departure.status).toBe("CANCELLED");
    expect(repo.unitOfWork.cancelOtherActiveDeparturesForVessel).toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({
        vesselId: "ves-1",
        excludeDepartureId: "dep-1",
        cancelReason: "Falla en bomba de achique",
        actorUserId: "admin-1",
      }),
    );
    expect(repo.createDeparture).not.toHaveBeenCalled();
    expect(repo.enqueueDepartureInTx).not.toHaveBeenCalled();
    expect(repo.unitOfWork.createReturnQueuedDeparture).not.toHaveBeenCalled();
    // La siguiente en abordar es otra embarcación (ves-2), nunca la cancelada (ves-1).
    expect(res.nextBoarding?.vesselId).toBe("ves-2");
  });
});
