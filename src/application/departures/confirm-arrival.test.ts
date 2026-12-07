import { describe, expect, it, vi } from "vitest";
import { createConfirmArrival } from "./confirm-arrival";
import { createRejectArrival } from "./reject-arrival";
import type { DepartureRecord, DepartureRepository } from "./ports";

const DOCK_COA = "11111111-1111-4111-8111-111111111111";
const DOCK_VAL = "22222222-2222-4222-8222-222222222222";
const ADMIN_ID = "33333333-3333-4333-8333-333333333333";
const DEP_ID = "44444444-4444-4444-8444-444444444444";

const now = new Date("2026-12-06T15:00:00.000Z");
const clock = { now: () => now };

function makeDep(overrides?: Partial<DepartureRecord>): DepartureRecord {
  return {
    id: DEP_ID,
    vesselId: "55555555-5555-4555-8555-555555555555",
    vesselKind: "BOAT",
    driverId: "66666666-6666-4666-8666-666666666666",
    originDockId: DOCK_COA,
    destinationDockId: DOCK_VAL,
    status: "QUEUED",
    queuePosition: 1,
    passengerCapacity: 40,
    occupiedSeats: 0,
    arrivalConfirmedAt: null,
    arrivalConfirmedById: null,
    startRequestedAt: null,
    startRequestedById: null,
    boardingStartedAt: null,
    boardingClosedAt: null,
    createdAt: now,
    vehicleCapacities: [],
    ...overrides,
  };
}

function setup(dep: DepartureRecord | null = makeDep(), serviceOpen = true) {
  const confirmArrivalInTx = vi.fn(async () => ({
    departure: makeDep({
      status: "BOARDING",
      queuePosition: null,
      arrivalConfirmedAt: now,
      arrivalConfirmedById: ADMIN_ID,
      boardingStartedAt: now,
    }),
    openedBoarding: true,
  }));
  const rejectArrivalInTx = vi.fn(async ({ reason }) =>
    makeDep({ status: "CANCELLED", queuePosition: null, cancelReason: reason }),
  );
  const repo = {
    findDepartureById: vi.fn(async () => dep),
    confirmArrivalInTx,
    rejectArrivalInTx,
  } as unknown as DepartureRepository;

  const schedule = {
    isServiceOpenAt: vi.fn(async () => ({
      open: serviceOpen,
      reason: serviceOpen ? undefined : "Fuera de horario.",
    })),
  };

  return {
    repo,
    confirmArrivalInTx,
    rejectArrivalInTx,
    confirmArrival: createConfirmArrival(repo, clock, schedule),
    rejectArrival: createRejectArrival(repo, clock),
  };
}

describe("confirmArrival y rejectArrival", () => {
  it("confirma llegada cuando está en horario y abre abordaje", async () => {
    const { confirmArrival, confirmArrivalInTx } = setup();
    const res = await confirmArrival({
      departureId: DEP_ID,
      actor: { userId: ADMIN_ID, dockId: DOCK_COA },
    });

    expect(res.openedBoarding).toBe(true);
    expect(res.departure.status).toBe("BOARDING");
    expect(confirmArrivalInTx).toHaveBeenCalledWith({
      departureId: DEP_ID,
      dockId: DOCK_COA,
      actorUserId: ADMIN_ID,
      confirmedAt: now,
    });
  });

  it("rechaza confirmar llegada con SERVICE_CLOSED si el muelle está cerrado", async () => {
    const { confirmArrival, confirmArrivalInTx } = setup(makeDep(), false);
    await expect(
      confirmArrival({
        departureId: DEP_ID,
        actor: { userId: ADMIN_ID, dockId: DOCK_COA },
      }),
    ).rejects.toMatchObject({ code: "SERVICE_CLOSED" });
    expect(confirmArrivalInTx).not.toHaveBeenCalled();
  });

  it("rechaza confirmar llegada de otro muelle o ya confirmada", async () => {
    const { confirmArrival } = setup();
    await expect(
      confirmArrival({
        departureId: DEP_ID,
        actor: { userId: ADMIN_ID, dockId: DOCK_VAL },
      }),
    ).rejects.toMatchObject({ code: "DOCK_ACCESS_DENIED" });

    const already = setup(makeDep({ arrivalConfirmedAt: now }));
    await expect(
      already.confirmArrival({
        departureId: DEP_ID,
        actor: { userId: ADMIN_ID, dockId: DOCK_COA },
      }),
    ).rejects.toMatchObject({ code: "ARRIVAL_ALREADY_CONFIRMED" });
  });

  it("rechaza llegada con motivo obligatorio y valida longitud mínima", async () => {
    const { rejectArrival, rejectArrivalInTx } = setup();
    await expect(
      rejectArrival({
        departureId: DEP_ID,
        reason: "No",
        actor: { userId: ADMIN_ID, dockId: DOCK_COA },
      }),
    ).rejects.toMatchObject({ code: "INVALID_REJECT_ARRIVAL_INPUT" });

    const res = await rejectArrival({
      departureId: DEP_ID,
      reason: "La lancha no ha atracado todavía",
      actor: { userId: ADMIN_ID, dockId: DOCK_COA },
    });
    expect(res.status).toBe("CANCELLED");
    expect(rejectArrivalInTx).toHaveBeenCalledOnce();
  });
});
