import { describe, expect, it, vi } from "vitest";

import type { DepartureStatus } from "@/domain/departures/departure-state";
import { DomainError } from "@/domain/shared/domain-error";

import { createFinishTrip } from "./finish-trip";
import type { QueueReturnInput, QueueReturnResult, TripDeparture, TripRepository } from "./ports";

function departure(status: DepartureStatus): TripDeparture {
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
    arrivalConfirmedAt: new Date("2026-11-28T14:50:00.000Z"),
    startRequestedAt: new Date("2026-11-28T14:58:00.000Z"),
    startRequestedById: "driver-1",
    departedAt: new Date("2026-11-28T15:00:00.000Z"),
    arrivedAt: null,
  };
}

function setup(status: DepartureStatus, assigned = true) {
  const trips: Pick<TripRepository, "findDeparture" | "isDriverAssignedToVessel"> = {
    findDeparture: vi.fn(async () => departure(status)),
    isDriverAssignedToVessel: vi.fn(async () => assigned),
  };
  const queueReturn = vi.fn(async (_input: QueueReturnInput): Promise<QueueReturnResult> => ({
    finishedDeparture: { id: "dep-1" },
    returnDeparture: { id: "dep-return-1", queuePosition: 2 },
  }));
  return { trips, queueReturn, finishTrip: createFinishTrip(trips, queueReturn) };
}

const driver = { userId: "driver-1", role: "DRIVER" as const };
const admin = (dockId: string | null) => ({ userId: "admin-1", role: "ADMIN" as const, dockId });

describe("finishTrip", () => {
  it("el chofer termina el viaje y delega en la salida de regreso", async () => {
    const { queueReturn, finishTrip } = setup("IN_TRANSIT");
    const result = await finishTrip({ departureId: "dep-1", actor: driver });

    expect(queueReturn).toHaveBeenCalledWith({
      departureId: "dep-1",
      actorUserId: "driver-1",
      actorDockId: "dock-val",
    });
    expect(result).toEqual({
      finishedDepartureId: "dep-1",
      returnDepartureId: "dep-return-1",
      returnQueuePosition: 2,
    });
  });

  it.each(["QUEUED", "BOARDING", "BOARDING_CLOSED", "FINISHED", "CANCELLED"] as const)(
    "rechaza terminar desde %s",
    async (status) => {
      const { queueReturn, finishTrip } = setup(status);
      await expect(finishTrip({ departureId: "dep-1", actor: driver })).rejects.toThrow(
        DomainError,
      );
      expect(queueReturn).not.toHaveBeenCalled();
    },
  );

  it("rechaza al chofer que no tiene asignada la embarcación", async () => {
    const { queueReturn, finishTrip } = setup("IN_TRANSIT", false);
    await expect(finishTrip({ departureId: "dep-1", actor: driver })).rejects.toThrow(DomainError);
    expect(queueReturn).not.toHaveBeenCalled();
  });

  it("el admin del muelle de origen o de destino puede terminar como respaldo", async () => {
    for (const dockId of ["dock-coa", "dock-val"]) {
      const { queueReturn, finishTrip } = setup("IN_TRANSIT");
      await finishTrip({ departureId: "dep-1", actor: admin(dockId) });
      expect(queueReturn).toHaveBeenCalledWith(
        expect.objectContaining({ actorUserId: "admin-1", actorDockId: "dock-val" }),
      );
    }
  });

  it("rechaza al admin de otro muelle o sin muelle", async () => {
    const { queueReturn, finishTrip } = setup("IN_TRANSIT");
    await expect(finishTrip({ departureId: "dep-1", actor: admin("dock-otro") })).rejects.toThrow(
      DomainError,
    );
    await expect(finishTrip({ departureId: "dep-1", actor: admin(null) })).rejects.toThrow(
      DomainError,
    );
    expect(queueReturn).not.toHaveBeenCalled();
  });

  it("rechaza una salida que no existe y datos inválidos", async () => {
    const { trips, finishTrip } = setup("IN_TRANSIT");
    vi.mocked(trips.findDeparture).mockResolvedValueOnce(null);
    await expect(finishTrip({ departureId: "x", actor: driver })).rejects.toThrow(DomainError);
    await expect(finishTrip({ departureId: "  ", actor: driver })).rejects.toThrow(DomainError);
  });

  it("si la salida de regreso falla, el error sube tal cual", async () => {
    const { queueReturn, finishTrip } = setup("IN_TRANSIT");
    queueReturn.mockRejectedValueOnce(new DomainError("DEPARTURE_CONFLICT", "Conflicto."));
    await expect(finishTrip({ departureId: "dep-1", actor: driver })).rejects.toMatchObject({
      code: "DEPARTURE_CONFLICT",
    });
  });
});
