import { describe, expect, it } from "vitest";

import {
  DEFAULT_FERRY_SPACE_CAPACITY,
  isVehicleSpace,
  VEHICLE_SPACE_LABELS,
  VEHICLE_SPACES,
  vehicleSpaceFullMessage,
  vehicleSpaceLabel,
} from "./vehicle-space";

describe("vehicle-space", () => {
  it("define los dos espacios compartidos y sus capacidades predeterminadas", () => {
    expect(VEHICLE_SPACES).toEqual(["CAR", "SMALL"]);
    expect(DEFAULT_FERRY_SPACE_CAPACITY).toEqual({ CAR: 15, SMALL: 10 });
  });

  it("expone etiquetas claras y mensajes de cupo lleno en español", () => {
    expect(VEHICLE_SPACE_LABELS.CAR).toBe("Autos y camionetas");
    expect(VEHICLE_SPACE_LABELS.SMALL).toBe("Motos y bicicletas");
    expect(vehicleSpaceLabel("CAR")).toBe("Autos y camionetas");
    expect(vehicleSpaceLabel("SMALL")).toBe("Motos y bicicletas");
    expect(vehicleSpaceFullMessage("CAR")).toContain("Ya no hay espacio para autos y camionetas");
    expect(vehicleSpaceFullMessage("SMALL")).toContain("Ya no hay espacio para motos y bicicletas");
  });

  it("valida cadenas de espacio", () => {
    expect(isVehicleSpace("CAR")).toBe(true);
    expect(isVehicleSpace("SMALL")).toBe(true);
    expect(isVehicleSpace("TRUCK")).toBe(false);
    expect(isVehicleSpace("")).toBe(false);
  });
});
