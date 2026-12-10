import { describe, expect, it, vi } from "vitest";

import type { Clock } from "@/application/shared/ports";
import type { DepartureStatus } from "@/domain/departures/departure-state";
import { DomainError } from "@/domain/shared/domain-error";

import type { LocationStore, TripDeparture, TripRepository } from "./ports";
import { createRecordLocation, MAX_POINTS_PER_MINUTE } from "./record-location";

const NOW = new Date("2026-11-28T15:10:00.000Z");
const DEPARTED = new Date("2026-11-28T15:00:00.000Z"); // 10 minutos de viaje
const clock: Clock = { now: () => NOW };
const ID = "3f2a1b4c-5d6e-4f70-8a9b-0c1d2e3f4a5b";

function departure(status: DepartureStatus): TripDeparture {
  return {
    id: ID,
    vesselId: "vessel-1",
    driverId: "driver-1",
    originDockId: "dock-coa",
    destinationDockId: "dock-val",
    status,
    occupiedSeats: 10,
    passengerCapacity: 40,
    departedAt: status === "IN_TRANSIT" ? DEPARTED : null,
    arrivedAt: null,
    startRequestedAt: null,
    startRequestedById: null,
  };
}

function setup(options: { status?: DepartureStatus; assigned?: boolean; stored?: number } = {}) {
  const trips: Pick<TripRepository, "findDeparture" | "isDriverAssignedToVessel"> = {
    findDeparture: vi.fn(async () => departure(options.status ?? "IN_TRANSIT")),
    isDriverAssignedToVessel: vi.fn(async () => options.assigned ?? true),
  };
  const store: LocationStore = {
    countPoints: vi.fn(async () => options.stored ?? 0),
    insertPoints: vi.fn(async (_id, points) => points.length),
  };
  return { trips, store, record: createRecordLocation(trips, store, clock) };
}

const at = (offsetMs: number) => ({
  latitude: 18.15,
  longitude: -94.42,
  recordedAt: NOW.getTime() + offsetMs,
});
const command = (points: unknown) => ({ driverId: "driver-1", departureId: ID, points });

describe("recordLocation", () => {
  it("guarda puntos válidos y los ordena por fecha", async () => {
    const { store, record } = setup();
    const result = await record(command([at(-1000), at(-9000)]));
    expect(result).toEqual({ accepted: 2, discarded: 0 });
    const saved = vi.mocked(store.insertPoints).mock.calls[0][1];
    expect(saved[0].recordedAt.getTime()).toBeLessThan(saved[1].recordedAt.getTime());
  });

  it.each(["BOARDING", "BOARDING_CLOSED", "FINISHED", "CANCELLED"] as const)(
    "rechaza si la salida está en %s (RF-074)",
    async (status) => {
      const { store, record } = setup({ status });
      await expect(record(command([at(0)]))).rejects.toThrow(DomainError);
      expect(store.insertPoints).not.toHaveBeenCalled();
    },
  );

  it("rechaza al chofer que no tiene asignada la embarcación", async () => {
    const { store, record } = setup({ assigned: false });
    await expect(record(command([at(0)]))).rejects.toThrow(DomainError);
    expect(store.insertPoints).not.toHaveBeenCalled();
  });

  it("rechaza una salida que no existe", async () => {
    const { trips, record } = setup();
    vi.mocked(trips.findDeparture).mockResolvedValueOnce(null);
    await expect(record(command([at(0)]))).rejects.toThrow(DomainError);
  });

  it("descarta puntos del futuro y anteriores a la salida, y guarda el resto", async () => {
    const { store, record } = setup();
    const result = await record(
      command([
        at(-1000), // válido
        at(10 * 60_000), // futuro
        { ...at(0), recordedAt: DEPARTED.getTime() - 5 * 60_000 }, // antes de salir
      ]),
    );
    expect(result).toEqual({ accepted: 1, discarded: 2 });
    expect(store.insertPoints).toHaveBeenCalledTimes(1);
  });

  it("si todos los puntos se descartan no guarda nada ni falla", async () => {
    const { store, record } = setup();
    const result = await record(command([at(10 * 60_000)]));
    expect(result).toEqual({ accepted: 0, discarded: 1 });
    expect(store.insertPoints).not.toHaveBeenCalled();
  });

  it("rechaza al pasar el tope de puntos por minuto de viaje", async () => {
    const budget = MAX_POINTS_PER_MINUTE * 10;
    const { store, record } = setup({ stored: budget });
    await expect(record(command([at(-1000)]))).rejects.toMatchObject({
      code: "LOCATION_RATE_LIMITED",
    });
    expect(store.insertPoints).not.toHaveBeenCalled();
  });

  it("acepta mientras quede presupuesto", async () => {
    const { record } = setup({ stored: MAX_POINTS_PER_MINUTE * 10 - 1 });
    await expect(record(command([at(-1000)]))).resolves.toEqual({ accepted: 1, discarded: 0 });
  });

  it("rechaza datos inválidos", async () => {
    const { record } = setup();
    await expect(record(command([{ ...at(0), latitude: 91 }]))).rejects.toThrow(DomainError);
    await expect(record(command([]))).rejects.toThrow(DomainError);
  });

  it("descarta un punto con más de 30 s de adelanto sobre la hora del servidor", async () => {
    const { store, record } = setup();
    const result = await record(command([at(45_000)]));
    expect(result).toEqual({ accepted: 0, discarded: 1 });
    expect(store.insertPoints).not.toHaveBeenCalled();
  });
});
