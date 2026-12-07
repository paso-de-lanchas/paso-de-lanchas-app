import { describe, expect, it } from "vitest";

import {
  buildDefaultVehicleCapacities,
  DEFAULT_FERRY_VEHICLE_CAPACITIES_BY_NAME,
  DEFAULT_PASSENGER_CAPACITY,
  defaultFerryCapacityForVehicleType,
} from "./default-capacities";

describe("default vessel capacities", () => {
  it("define 40 pasajeros para lancha y transbordador", () => {
    expect(DEFAULT_PASSENGER_CAPACITY.BOAT).toBe(40);
    expect(DEFAULT_PASSENGER_CAPACITY.FERRY).toBe(40);
  });

  it("asigna las capacidades predeterminadas del transbordador por nombre de catálogo", () => {
    expect(DEFAULT_FERRY_VEHICLE_CAPACITIES_BY_NAME).toEqual({
      Automóvil: 15,
      Camioneta: 15,
      Motocicleta: 10,
      Bicicleta: 10,
    });
    expect(defaultFerryCapacityForVehicleType("Automóvil")).toBe(15);
    expect(defaultFerryCapacityForVehicleType("automovil")).toBe(15);
    expect(defaultFerryCapacityForVehicleType("Camioneta")).toBe(15);
    expect(defaultFerryCapacityForVehicleType("Motocicleta")).toBe(10);
    expect(defaultFerryCapacityForVehicleType("Bicicleta")).toBe(10);
    expect(defaultFerryCapacityForVehicleType("Otro")).toBe(0);
  });

  it("construye capacidades por tipo para transbordador y ceros para lancha", () => {
    const types = [
      { id: 1, name: "Automóvil" },
      { id: 2, name: "Motocicleta" },
      { id: 3, name: "Camioneta" },
      { id: 4, name: "Bicicleta" },
    ];

    expect(buildDefaultVehicleCapacities("FERRY", types)).toEqual({
      1: 15,
      2: 10,
      3: 15,
      4: 10,
    });
    expect(buildDefaultVehicleCapacities("BOAT", types)).toEqual({
      1: 0,
      2: 0,
      3: 0,
      4: 0,
    });
  });
});
