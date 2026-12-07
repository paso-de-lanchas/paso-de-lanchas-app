import { describe, expect, it, vi } from "vitest";

import type { DepartureRecord, DepartureRepository } from "./ports";
import { createReturnDeparture } from "./create-return-departure";

const now = new Date("2026-12-06T15:00:00.000Z");
const clock = { now: () => now };

function departure(over: Partial<DepartureRecord>): DepartureRecord {
  return {
    id: "dep-1",
    vesselId: "ves-1",
    vesselKind: "BOAT",
    driverId: "drv-1",
    originDockId: "coa",
    destinationDockId: "val",
    status: "IN_TRANSIT",
    queuePosition: null,
    passengerCapacity: 20,
    occupiedSeats: 5,
    arrivalConfirmedAt: new Date("2026-12-06T14:30:00.000Z"),
    arrivalConfirmedById: "admin-1",
    startRequestedAt: new Date("2026-12-06T14:45:00.000Z"),
    startRequestedById: "drv-1",
    boardingStartedAt: null,
    boardingClosedAt: null,
    createdAt: now,
    vehicleCapacities: [],
    ...over,
  };
}

function setup(state: { hasBoarding: boolean; queuedCount: number; maxQueuePosition: number }) {
  const uow = {
    run: vi.fn(async (work: (tx: unknown) => Promise<unknown>) => work("tx")),
    lockDockQueue: vi.fn().mockResolvedValue(state),
    markDepartureFinished: vi.fn().mockResolvedValue(departure({ status: "FINISHED" })),
    createReturnQueuedDeparture: vi.fn(async (_tx: unknown, data: Partial<DepartureRecord>) =>
      departure({ id: "dep-back", ...data }),
    ),
    startQueueHead: vi.fn(),
    recordAudit: vi.fn().mockResolvedValue(undefined),
  };
  const repo = {
    findDepartureById: vi.fn().mockResolvedValue(departure({})),
    unitOfWork: uow,
  } as unknown as DepartureRepository;
  return { repo, uow };
}

const input = { departureId: "dep-1", actorUserId: "drv-1", actorDockId: "val" };

describe("createReturnDeparture (siempre QUEUED sin confirmar llegada)", () => {
  it("aunque el muelle esté libre y en horario, el regreso queda QUEUED sin confirmar llegada", async () => {
    const { repo, uow } = setup({ hasBoarding: false, queuedCount: 0, maxQueuePosition: 0 });
    const { returnDeparture } = await createReturnDeparture(repo, clock)(input);
    expect(returnDeparture.status).toBe("QUEUED");
    expect(returnDeparture.queuePosition).toBe(1);
    expect(returnDeparture.arrivalConfirmedAt).toBeNull();
    expect(uow.lockDockQueue).toHaveBeenCalledWith("tx", "val", "BOAT");
    expect(uow.recordAudit.mock.calls.map((c) => c[1].action)).toEqual([
      "TRIP_FINISHED_RETURN_QUEUED",
    ]);
    expect(uow.startQueueHead).not.toHaveBeenCalled();
  });

  it("con otra abordando y fila existente, queda al final de la fila de su tipo sin confirmar", async () => {
    const { repo, uow } = setup({ hasBoarding: true, queuedCount: 2, maxQueuePosition: 2 });
    const { returnDeparture } = await createReturnDeparture(repo, clock)(input);
    expect(returnDeparture.status).toBe("QUEUED");
    expect(returnDeparture.queuePosition).toBe(3);
    expect(returnDeparture.arrivalConfirmedAt).toBeNull();
    expect(uow.recordAudit).toHaveBeenCalledTimes(1);
    expect(uow.startQueueHead).not.toHaveBeenCalled();
  });
});
