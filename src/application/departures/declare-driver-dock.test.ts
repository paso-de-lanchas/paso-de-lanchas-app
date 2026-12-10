import { describe, expect, it, vi } from "vitest";
import { DomainError } from "@/domain/shared/domain-error";
import { createDeclareDriverDock } from "./declare-driver-dock";
import type { DepartureRecord, DepartureRepository, EligibleVessel } from "./ports";

const DOCK_COA = "11111111-1111-4111-8111-111111111111";
const DOCK_VAL = "22222222-2222-4222-8222-222222222222";
const DRIVER_ID = "33333333-3333-4333-8333-333333333333";
const VESSEL_ID = "44444444-4444-4444-8444-444444444444";

const clock = { now: () => new Date("2026-12-06T12:00:00.000Z") };

function makeVessel(overrides?: Partial<EligibleVessel>): EligibleVessel {
  return {
    id: VESSEL_ID,
    code: "L-01",
    name: "Lancha 01",
    kind: "BOAT",
    status: "ACTIVE",
    passengerCapacity: 40,
    activeDriverId: DRIVER_ID,
    vehicleCapacities: [],
    ...overrides,
  };
}

function setup(options?: { vessel?: EligibleVessel | null; assigned?: boolean }) {
  const vessel = options?.vessel !== undefined ? options.vessel : makeVessel();
  const declareDriverDockInTx = vi.fn(async (params) => ({
    departure: {
      id: "dep-new",
      vesselId: params.vesselId,
      vesselKind: params.vesselKind,
      driverId: params.driverId,
      originDockId: params.dockId,
      destinationDockId: params.destinationDockId,
      status: "QUEUED",
      queuePosition: 1,
      passengerCapacity: params.passengerCapacity,
      occupiedSeats: 0,
      arrivalConfirmedAt: null,
      arrivalConfirmedById: null,
      startRequestedAt: null,
      startRequestedById: null,
      boardingStartedAt: null,
      boardingClosedAt: null,
      createdAt: params.declaredAt,
      vehicleCapacities: [],
    } satisfies DepartureRecord,
    cancelledPreviousId: null,
  }));

  const repo = {
    findEligibleVessel: vi.fn(async () => vessel),
    isDriverAssignedToVessel: vi.fn(async () => options?.assigned ?? true),
    listDocks: vi.fn(async () => [
      { id: DOCK_COA, code: "COA", name: "Coatzacoalcos" },
      { id: DOCK_VAL, code: "VAL", name: "Villa Allende" },
    ]),
    declareDriverDockInTx,
  } as unknown as DepartureRepository;

  return { repo, declareDriverDockInTx, declareDriverDock: createDeclareDriverDock(repo, clock) };
}

describe("declareDriverDock", () => {
  it("declara muelle y crea salida QUEUED sin confirmar llegada con destino en el otro muelle", async () => {
    const { declareDriverDockInTx, declareDriverDock } = setup();
    const res = await declareDriverDock({
      driverId: DRIVER_ID,
      vesselId: VESSEL_ID,
      dockId: DOCK_COA,
    });

    expect(res.departure.status).toBe("QUEUED");
    expect(res.departure.arrivalConfirmedAt).toBeNull();
    expect(declareDriverDockInTx).toHaveBeenCalledWith(
      expect.objectContaining({
        driverId: DRIVER_ID,
        vesselId: VESSEL_ID,
        vesselKind: "BOAT",
        dockId: DOCK_COA,
        destinationDockId: DOCK_VAL,
      }),
    );
  });

  it("rechaza si la embarcación no está asignada al chofer", async () => {
    const { declareDriverDock, declareDriverDockInTx } = setup({ assigned: false });
    await expect(
      declareDriverDock({ driverId: DRIVER_ID, vesselId: VESSEL_ID, dockId: DOCK_COA }),
    ).rejects.toMatchObject({ code: "VESSEL_ACCESS_DENIED" });
    expect(declareDriverDockInTx).not.toHaveBeenCalled();
  });

  it("rechaza si la embarcación no está activa", async () => {
    const { declareDriverDock } = setup({ vessel: makeVessel({ status: "MAINTENANCE" }) });
    await expect(
      declareDriverDock({ driverId: DRIVER_ID, vesselId: VESSEL_ID, dockId: DOCK_COA }),
    ).rejects.toMatchObject({ code: "VESSEL_NOT_ACTIVE" });
  });

  it("rechaza si el muelle no existe", async () => {
    const { declareDriverDock } = setup();
    await expect(
      declareDriverDock({
        driverId: DRIVER_ID,
        vesselId: VESSEL_ID,
        dockId: "99999999-9999-4999-8999-999999999999",
      }),
    ).rejects.toMatchObject({ code: "DOCK_NOT_FOUND" });
  });

  it("rechaza entradas que no son UUID válidos", async () => {
    const { declareDriverDock } = setup();
    await expect(
      declareDriverDock({ driverId: "bad", vesselId: VESSEL_ID, dockId: DOCK_COA }),
    ).rejects.toThrow(DomainError);
  });

  it("rechaza con QUEUE_EXIT_REQUIRED si la embarcación está en fila confirmada", async () => {
    const { repo, declareDriverDockInTx } = setup();
    repo.findActiveDepartureByVessel = vi.fn().mockResolvedValue({
      id: "dep-confirmed",
      vesselId: VESSEL_ID,
      vesselKind: "BOAT",
      driverId: DRIVER_ID,
      originDockId: DOCK_COA,
      destinationDockId: DOCK_VAL,
      status: "QUEUED",
      queuePosition: 1,
      passengerCapacity: 40,
      occupiedSeats: 0,
      arrivalConfirmedAt: new Date("2026-12-06T11:50:00.000Z"),
      arrivalConfirmedById: "admin-1",
      startRequestedAt: null,
      startRequestedById: null,
      boardingStartedAt: null,
      boardingClosedAt: null,
      createdAt: new Date("2026-12-06T11:45:00.000Z"),
      vehicleCapacities: [],
    } satisfies DepartureRecord);
    const declareDriverDock = createDeclareDriverDock(repo, clock);

    await expect(
      declareDriverDock({ driverId: DRIVER_ID, vesselId: VESSEL_ID, dockId: DOCK_VAL }),
    ).rejects.toMatchObject({
      code: "QUEUE_EXIT_REQUIRED",
      message: "Ya estás en la fila de Coatzacoalcos. Solicita al administrador salir de la fila.",
    });
    expect(declareDriverDockInTx).not.toHaveBeenCalled();
  });
});
