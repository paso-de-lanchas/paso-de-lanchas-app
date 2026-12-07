import { describe, expect, it } from "vitest";

import { isValidVesselCode, nextFreeVesselCodes, vesselCodePrefix } from "./vessel-code";

describe("vessel-code", () => {
  it("devuelve el prefijo correcto por tipo", () => {
    expect(vesselCodePrefix("BOAT")).toBe("L");
    expect(vesselCodePrefix("FERRY")).toBe("T");
  });

  it("valida el patrón L-NN / T-NN y rechaza 00, prefijo incorrecto o formatos libres", () => {
    expect(isValidVesselCode("L-01", "BOAT")).toBe(true);
    expect(isValidVesselCode(" l-99 ", "BOAT")).toBe(true);
    expect(isValidVesselCode("T-01", "FERRY")).toBe(true);
    expect(isValidVesselCode("T-42", "FERRY")).toBe(true);

    expect(isValidVesselCode("L-00", "BOAT")).toBe(false);
    expect(isValidVesselCode("T-00", "FERRY")).toBe(false);
    expect(isValidVesselCode("T-01", "BOAT")).toBe(false);
    expect(isValidVesselCode("L-01", "FERRY")).toBe(false);
    expect(isValidVesselCode("L-1", "BOAT")).toBe(false);
    expect(isValidVesselCode("L-100", "BOAT")).toBe(false);
    expect(isValidVesselCode("FLUJO-01", "BOAT")).toBe(false);
  });

  it("calcula los siguientes códigos libres rellenando huecos", () => {
    expect(nextFreeVesselCodes("BOAT", ["L-01", "l-03", "T-01"], 4)).toEqual([
      "L-02",
      "L-04",
      "L-05",
      "L-06",
    ]);
    expect(nextFreeVesselCodes("FERRY", ["T-01", "T-02"], 3)).toEqual(["T-03", "T-04", "T-05"]);
  });

  it("respeta el límite 99 cuando casi todos están ocupados", () => {
    const used = Array.from({ length: 97 }, (_, i) => `L-${String(i + 1).padStart(2, "0")}`);
    expect(nextFreeVesselCodes("BOAT", used, 10)).toEqual(["L-98", "L-99"]);
  });
});
