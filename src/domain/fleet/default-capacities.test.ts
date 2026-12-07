import { describe, expect, it } from "vitest";

import {
  buildDefaultVehicleSpaceCapacities,
  DEFAULT_PASSENGER_CAPACITY,
  defaultCapacityForVehicleSpace,
} from "./default-capacities";

describe("default vessel capacities", () => {
  it("define 40 pasajeros para lancha y transbordador", () => {
    expect(DEFAULT_PASSENGER_CAPACITY.BOAT).toBe(40);
    expect(DEFAULT_PASSENGER_CAPACITY.FERRY).toBe(40);
  });

  it("asigna las capacidades predeterminadas del transbordador por espacio compartido", () => {
    expect(defaultCapacityForVehicleSpace("FERRY", "CAR")).toBe(15);
    expect(defaultCapacityForVehicleSpace("FERRY", "SMALL")).toBe(10);
    expect(defaultCapacityForVehicleSpace("BOAT", "CAR")).toBe(0);
    expect(defaultCapacityForVehicleSpace("BOAT", "SMALL")).toBe(0);
  });

  it("construye capacidades por espacio para transbordador y ceros para lancha", () => {
    expect(buildDefaultVehicleSpaceCapacities("FERRY")).toEqual({
      CAR: 15,
      SMALL: 10,
    });
    expect(buildDefaultVehicleSpaceCapacities("BOAT")).toEqual({
      CAR: 0,
      SMALL: 0,
    });
  });
});
