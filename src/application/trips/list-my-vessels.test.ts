import { describe, expect, it } from "vitest";

import type { VesselStatus } from "@/domain/fleet/vessel";
import { DomainError } from "@/domain/shared/domain-error";

import { createListMyVessels } from "./list-my-vessels";
import type { DriverVessel } from "./ports";

function vessel(
  status: "BOARDING" | "BOARDING_CLOSED" | "IN_TRANSIT" | "QUEUED" | null,
  vesselStatus: VesselStatus = "ACTIVE",
  startRequestedAt: Date | null = null,
): DriverVessel {
  return {
    vesselId: "v-1",
    code: "L-01",
    name: "Lancha 1",
    kind: "BOAT",
    color: "Azul",
    passengerCapacity: 40,
    status: vesselStatus,
    departure: status
      ? {
          id: "dep-1",
          status,
          queuePosition: status === "QUEUED" ? 2 : null,
          originDockCode: "COA",
          originDockName: "Coatzacoalcos",
          destinationDockCode: "VAL",
          destinationDockName: "Villa Allende",
          occupiedSeats: 12,
          passengerCapacity: 40,
          arrivalConfirmedAt: status === "QUEUED" ? null : new Date("2026-12-06T14:00:00Z"),
          startRequestedAt,
          departedAt: null,
          vehicleCapacities: [],
        }
      : null,
  };
}

const listWith = (...vessels: DriverVessel[]) =>
  createListMyVessels({ listVesselsOfDriver: async () => vessels });

describe("listMyVessels", () => {
  it("calcula los lugares libres", async () => {
    const [result] = await listWith(vessel("BOARDING"))("driver-1");
    expect(result.availableSeats).toBe(28);
  });

  it("sin salida actual no hay lugares ni botones", async () => {
    const [result] = await listWith(vessel(null))("driver-1");
    expect(result.availableSeats).toBeNull();
    expect(result.canRequestStart).toBe(false);
    expect(result.canFinish).toBe(false);
  });

  it.each([
    ["QUEUED", false, false],
    ["BOARDING", true, false],
    ["BOARDING_CLOSED", true, false],
    ["IN_TRANSIT", false, true],
  ] as const)(
    "%s: canRequestStart=%s, canFinish=%s",
    async (status, canRequestStart, canFinish) => {
      const [result] = await listWith(vessel(status))("driver-1");
      expect(result.canRequestStart).toBe(canRequestStart);
      expect(result.canFinish).toBe(canFinish);
    },
  );

  it("si ya solicitó salida, marca hasPendingStartRequest y deshabilita nueva solicitud", async () => {
    const [result] = await listWith(vessel("BOARDING", "ACTIVE", new Date("2026-12-06T14:15:00Z")))(
      "driver-1",
    );
    expect(result.hasPendingStartRequest).toBe(true);
    expect(result.canRequestStart).toBe(false);
  });

  it.each(["MAINTENANCE", "SEIZED", "OUT_OF_SERVICE"] as const)(
    "una embarcación %s no puede solicitar salida",
    async (vesselStatus) => {
      const [result] = await listWith(vessel("BOARDING", vesselStatus))("driver-1");
      expect(result.canRequestStart).toBe(false);
    },
  );

  it("rechaza un chofer vacío", async () => {
    await expect(listWith()("  ")).rejects.toThrow(DomainError);
  });
});
