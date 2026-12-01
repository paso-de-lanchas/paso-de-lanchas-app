import { describe, expect, it, vi } from "vitest";

import type { DepartureRecord, DepartureRepository } from "./ports";
import { createReturnDeparture } from "./create-return-departure";

const now = new Date("2026-12-01T15:00:00.000Z");
const clock = { now: () => now };

function departure(over: Partial<DepartureRecord>): DepartureRecord {
  return {
    id: "dep-1",
    vesselId: "ves-1",
    driverId: "drv-1",
    originDockId: "coa",
    destinationDockId: "val",
    status: "IN_TRANSIT",
    queuePosition: null,
    passengerCapacity: 20,
    occupiedSeats: 5,
    vehicleCapacities: [],
    ...over,
  } as DepartureRecord;
}

function setup(state: { hasBoarding: boolean; queuedCount: number; maxQueuePosition: number }) {
  const uow = {
    run: vi.fn(async (work: (tx: unknown) => Promise<unknown>) => work("tx")),
    lockDockQueue: vi.fn().mockResolvedValue(state),
    markDepartureFinished: vi.fn().mockResolvedValue(departure({ status: "FINISHED" })),
    createReturnQueuedDeparture: vi.fn(async (_tx: unknown, data: Partial<DepartureRecord>) =>
      departure({ id: "dep-back", ...data }),
    ),
    startQueueHead: vi.fn().mockResolvedValue(departure({ id: "dep-head", status: "BOARDING" })),
    recordAudit: vi.fn().mockResolvedValue(undefined),
  };
  const repo = {
    findDepartureById: vi.fn().mockResolvedValue(departure({})),
    unitOfWork: uow,
  } as unknown as DepartureRepository;
  return { repo, uow };
}

const input = { departureId: "dep-1", actorUserId: "drv-1", actorDockId: "val" };

describe("createReturnDeparture (#88)", () => {
  it("con el muelle libre y en horario, el regreso abre su abordaje", async () => {
    const { repo, uow } = setup({ hasBoarding: false, queuedCount: 0, maxQueuePosition: 0 });
    const { returnDeparture } = await createReturnDeparture(repo, clock)(input);
    expect(returnDeparture.status).toBe("BOARDING");
    expect(returnDeparture.queuePosition).toBeNull();
    expect(uow.lockDockQueue).toHaveBeenCalledWith("tx", "val");
    expect(uow.recordAudit.mock.calls.map((c) => c[1].action)).toEqual([
      "TRIP_FINISHED_RETURN_QUEUED",
      "DEPARTURE_BOARDING_STARTED",
    ]);
    expect(uow.startQueueHead).not.toHaveBeenCalled();
  });

  it("con otra abordando, queda al final de la fila", async () => {
    const { repo, uow } = setup({ hasBoarding: true, queuedCount: 2, maxQueuePosition: 2 });
    const { returnDeparture } = await createReturnDeparture(repo, clock)(input);
    expect(returnDeparture.status).toBe("QUEUED");
    expect(returnDeparture.queuePosition).toBe(3);
    expect(uow.recordAudit).toHaveBeenCalledTimes(1);
    expect(uow.startQueueHead).not.toHaveBeenCalled();
  });

  it("si nadie abordaba pero había fila atorada, pasa a abordar la primera", async () => {
    const { repo, uow } = setup({ hasBoarding: false, queuedCount: 1, maxQueuePosition: 1 });
    const { returnDeparture } = await createReturnDeparture(repo, clock)(input);
    expect(returnDeparture.status).toBe("QUEUED");
    expect(returnDeparture.queuePosition).toBe(2);
    expect(uow.startQueueHead).toHaveBeenCalledWith("tx", "val", now);
    expect(uow.recordAudit.mock.calls[1][1]).toMatchObject({
      action: "DEPARTURE_BOARDING_STARTED",
      entityId: "dep-head",
    });
  });

  it("fuera de horario, el regreso espera en la fila aunque el muelle esté libre", async () => {
    const { repo, uow } = setup({ hasBoarding: false, queuedCount: 0, maxQueuePosition: 0 });
    const schedule = { isServiceOpenAt: vi.fn().mockResolvedValue({ open: false }) };
    const { returnDeparture } = await createReturnDeparture(repo, clock, schedule)(input);
    expect(returnDeparture.status).toBe("QUEUED");
    expect(returnDeparture.queuePosition).toBe(1);
    expect(uow.startQueueHead).not.toHaveBeenCalled();
    expect(schedule.isServiceOpenAt).toHaveBeenCalledWith("val", now);
  });
});
