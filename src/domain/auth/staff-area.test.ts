import { describe, expect, it } from "vitest";

import {
  areaLabel,
  areasCompatible,
  assertCanOperateKind,
  canOperateKind,
  effectiveArea,
} from "./staff-area";

describe("área del administrador (staff-area)", () => {
  it("areasCompatible solo rechaza cuando ambas áreas son especializadas y distintas", () => {
    expect(areasCompatible(null, null)).toBe(true);
    expect(areasCompatible(null, "BOAT")).toBe(true);
    expect(areasCompatible(null, "FERRY")).toBe(true);
    expect(areasCompatible("BOAT", null)).toBe(true);
    expect(areasCompatible("FERRY", null)).toBe(true);
    expect(areasCompatible("BOAT", "BOAT")).toBe(true);
    expect(areasCompatible("FERRY", "FERRY")).toBe(true);
    expect(areasCompatible("BOAT", "FERRY")).toBe(false);
    expect(areasCompatible("FERRY", "BOAT")).toBe(false);
  });

  it("effectiveArea toma el área más restrictiva", () => {
    expect(effectiveArea(null, null)).toBeNull();
    expect(effectiveArea(null, "BOAT")).toBe("BOAT");
    expect(effectiveArea(null, "FERRY")).toBe("FERRY");
    expect(effectiveArea("BOAT", null)).toBe("BOAT");
    expect(effectiveArea("FERRY", null)).toBe("FERRY");
    expect(effectiveArea("BOAT", "BOAT")).toBe("BOAT");
    expect(effectiveArea("FERRY", "FERRY")).toBe("FERRY");
  });

  it("canOperateKind permite todo en General y solo su tipo cuando está restringida", () => {
    expect(canOperateKind(null, "BOAT")).toBe(true);
    expect(canOperateKind(null, "FERRY")).toBe(true);
    expect(canOperateKind("BOAT", "BOAT")).toBe(true);
    expect(canOperateKind("BOAT", "FERRY")).toBe(false);
    expect(canOperateKind("FERRY", "FERRY")).toBe(true);
    expect(canOperateKind("FERRY", "BOAT")).toBe(false);
  });

  it("assertCanOperateKind lanza OUT_OF_AREA con el mensaje correspondiente", () => {
    expect(() => assertCanOperateKind(null, "BOAT")).not.toThrow();
    expect(() => assertCanOperateKind(null, "FERRY")).not.toThrow();
    expect(() => assertCanOperateKind("BOAT", "BOAT")).not.toThrow();
    expect(() => assertCanOperateKind("FERRY", "FERRY")).not.toThrow();

    expect(() => assertCanOperateKind("BOAT", "FERRY")).toThrowError(
      expect.objectContaining({
        code: "OUT_OF_AREA",
        message: "Esta computadora solo opera lanchas.",
      }),
    );
    expect(() => assertCanOperateKind("FERRY", "BOAT")).toThrowError(
      expect.objectContaining({
        code: "OUT_OF_AREA",
        message: "Esta computadora solo opera el transbordador.",
      }),
    );
  });

  it("areaLabel devuelve la etiqueta legible en español", () => {
    expect(areaLabel(null)).toBe("General");
    expect(areaLabel("BOAT")).toBe("Lanchas");
    expect(areaLabel("FERRY")).toBe("Transbordador");
  });
});
