import { describe, expect, it } from "vitest";

import { buildQrPayload, parseQrPayload, timeStepAt } from "./qr-payload";

const VEHICLE_UUID = "11111111-1111-4111-8111-111111111111";
const VEHICLE_HEX = "11111111111141118111111111111111";

describe("qr-payload", () => {
  it("ida y vuelta: parse(build(x)) devuelve x", () => {
    const original = { credentialId: "a1b2-c3", code: "012345" };
    expect(parseQrPayload(buildQrPayload(original))).toEqual(original);
  });

  it("ida y vuelta con vehículo: conserva el código TOTP y agrega .V<uuid compacto>", () => {
    const built = buildQrPayload({
      credentialId: "a1b2-c3",
      code: "012345",
      vehicleId: VEHICLE_UUID,
    });
    expect(built).toBe(`PL1.a1b2-c3.012345.V${VEHICLE_HEX}`);
    expect(parseQrPayload(built)).toEqual({
      credentialId: "a1b2-c3",
      code: "012345",
      vehicleId: VEHICLE_UUID,
    });
  });

  it("normaliza a minúsculas un sufijo de vehículo en mayúsculas", () => {
    const upper = `PL1.abc.123456.V${"AABBCCDD112243338444555566667777"}`;
    expect(parseQrPayload(upper)).toEqual({
      credentialId: "abc",
      code: "123456",
      vehicleId: "aabbccdd-1122-4333-8444-555566667777",
    });
  });

  it("lanza error si buildQrPayload recibe un vehicleId que no es UUID", () => {
    expect(() =>
      buildQrPayload({ credentialId: "abc", code: "123456", vehicleId: "no-es-uuid" }),
    ).toThrow();
  });

  it("tolera espacios alrededor", () => {
    expect(parseQrPayload(" PL1.abc.123456 ")).toEqual({ credentialId: "abc", code: "123456" });
  });

  it.each([
    ["vacío", ""],
    ["otro prefijo", "PL2.abc.123456"],
    ["código de 5 dígitos", "PL1.abc.12345"],
    ["código de 7 dígitos", "PL1.abc.1234567"],
    ["código con letras", "PL1.abc.12345a"],
    ["una parte de más", "PL1.abc.123456.extra"],
    ["sufijo de vehículo vacío", "PL1.abc.123456.V"],
    ["sufijo de vehículo corto", "PL1.abc.123456.V1234"],
    ["sufijo de vehículo con guiones", `PL1.abc.123456.V${VEHICLE_UUID}`],
    ["sufijo de vehículo no hexadecimal", `PL1.abc.123456.V${"z".repeat(32)}`],
    ["sufijo con prefijo incorrecto", `PL1.abc.123456.X${VEHICLE_HEX}`],
    ["una parte de menos", "PL1.123456"],
  ])("rechaza %s", (_nombre, texto) => {
    expect(parseQrPayload(texto)).toBeNull();
  });
});

describe("timeStepAt", () => {
  it("cuenta ventanas desde 1970", () => {
    expect(timeStepAt(1_700_000_010_000, 30)).toBe(56_666_667);
  });

  it("cambia justo en el límite de la ventana", () => {
    const start = 56_666_667 * 30 * 1000;
    expect(timeStepAt(start - 1, 30)).toBe(56_666_666);
    expect(timeStepAt(start, 30)).toBe(56_666_667);
  });
});
