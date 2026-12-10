import { describe, expect, it } from "vitest";

import { buildQrPayload, timeStepAt } from "@/domain/qr/qr-payload";
import { decryptSecret, encryptSecret } from "@/infrastructure/qr/secret-cipher";
import { codeForTimeStep, newSecret } from "@/infrastructure/qr/totp";

import { createInMemoryQrRepository } from "./in-memory-qr-repository";
import { verifyQr, type VerifyQrDeps } from "./verify-qr";

const KEY = "clave-de-prueba-larga-y-aleatoria";
const NOW = 1_700_000_010_000; // reloj fijo, en milisegundos
const STEP = 30;
const CURRENT = timeStepAt(NOW, STEP);

async function setup() {
  const repository = createInMemoryQrRepository();
  const secret = newSecret();
  const { id } = await repository.replaceActive("user-1", encryptSecret(secret, KEY));

  const deps: VerifyQrDeps = {
    repository,
    decryptSecret: (stored) => decryptSecret(stored, KEY),
    codeFor: codeForTimeStep,
    now: () => NOW,
    stepSeconds: STEP,
  };

  // Arma el texto del QR con el código de (paso actual + offset).
  const payloadAt = async (offset: number) =>
    buildQrPayload({
      credentialId: id,
      code: await codeForTimeStep(secret, CURRENT + offset, STEP),
    });

  return { repository, deps, id, secret, payloadAt };
}

describe("verifyQr", () => {
  it("acepta el código del paso actual", async () => {
    const { deps, id, payloadAt } = await setup();
    const result = await verifyQr(await payloadAt(0), deps);
    expect(result).toEqual({ valid: true, userId: "user-1", credentialId: id, timeStep: CURRENT });
  });

  it("acepta el paso anterior y el siguiente (±1)", async () => {
    const { deps, payloadAt } = await setup();
    expect(await verifyQr(await payloadAt(-1), deps)).toMatchObject({
      valid: true,
      timeStep: CURRENT - 1,
    });
    expect(await verifyQr(await payloadAt(1), deps)).toMatchObject({
      valid: true,
      timeStep: CURRENT + 1,
    });
  });

  it("rechaza con EXPIRED códigos vencidos dentro de los últimos 20 pasos", async () => {
    const { deps, payloadAt } = await setup();
    expect(await verifyQr(await payloadAt(-2), deps)).toEqual({
      valid: false,
      reason: "EXPIRED",
    });
    expect(await verifyQr(await payloadAt(-20), deps)).toEqual({
      valid: false,
      reason: "EXPIRED",
    });
  });

  it("rechaza con TAMPERED códigos fuera de la ventana de expiración (muy viejos o futuros)", async () => {
    const { deps, payloadAt } = await setup();
    expect(await verifyQr(await payloadAt(-21), deps)).toEqual({
      valid: false,
      reason: "TAMPERED",
    });
    expect(await verifyQr(await payloadAt(2), deps)).toEqual({
      valid: false,
      reason: "TAMPERED",
    });
  });

  it("calcula siempre la misma cantidad de pasos candidatos sin atajos", async () => {
    const { deps, payloadAt } = await setup();
    const calls: number[] = [];
    const trackedDeps: VerifyQrDeps = {
      ...deps,
      codeFor: async (secret, step, stepSeconds) => {
        calls.push(step);
        return deps.codeFor(secret, step, stepSeconds);
      },
    };

    const validPayload = await payloadAt(0);
    await verifyQr(validPayload, trackedDeps);
    const validCalls = calls.length;

    calls.length = 0;
    const expiredPayload = await payloadAt(-5);
    await verifyQr(expiredPayload, trackedDeps);
    const expiredCalls = calls.length;

    calls.length = 0;
    const tamperedPayload = await payloadAt(5);
    await verifyQr(tamperedPayload, trackedDeps);
    const tamperedCalls = calls.length;

    expect(validCalls).toBe(22);
    expect(expiredCalls).toBe(validCalls);
    expect(tamperedCalls).toBe(validCalls);
  });

  it("rechaza con TAMPERED un código de otra credencial", async () => {
    const { deps, id } = await setup();
    const otherSecret = newSecret();
    const code = await codeForTimeStep(otherSecret, CURRENT, STEP);
    expect(await verifyQr(buildQrPayload({ credentialId: id, code }), deps)).toEqual({
      valid: false,
      reason: "TAMPERED",
    });
  });

  it("rechaza con TAMPERED una credencial que no existe", async () => {
    const { deps } = await setup();
    expect(await verifyQr("PL1.no-existe.123456", deps)).toEqual({
      valid: false,
      reason: "TAMPERED",
    });
  });

  it("rechaza con REVOKED una credencial revocada", async () => {
    const { repository, deps, payloadAt } = await setup();
    const payload = await payloadAt(0);
    await repository.replaceActive("user-1", "otro-secreto-cifrado"); // revoca la anterior
    expect(await verifyQr(payload, deps)).toEqual({ valid: false, reason: "REVOKED" });
  });

  it("rechaza con MALFORMED entradas con formato roto, sin lanzar errores", async () => {
    const { deps } = await setup();
    for (const bad of [
      "",
      "hola",
      "PL2.abc.123456",
      "PL1.abc.12345",
      null,
      undefined,
      42,
      "x".repeat(500),
    ]) {
      expect(await verifyQr(bad, deps)).toEqual({ valid: false, reason: "MALFORMED" });
    }
  });

  it("rechaza con TAMPERED si el secreto guardado no se puede descifrar", async () => {
    const { repository, deps } = await setup();
    const { id } = await repository.replaceActive("user-2", "texto-corrupto");
    expect(await verifyQr(`PL1.${id}.123456`, deps)).toEqual({
      valid: false,
      reason: "TAMPERED",
    });
  });

  it("nunca devuelve el secreto", async () => {
    const { deps, secret, payloadAt } = await setup();
    const result = await verifyQr(await payloadAt(0), deps);
    expect(JSON.stringify(result)).not.toContain(secret);
  });

  it("verifica solo el TOTP cuando el QR trae vehículo y devuelve vehicleId", async () => {
    const { deps, id, secret } = await setup();
    const vehicleId = "11111111-1111-4111-8111-111111111111";
    const code = await codeForTimeStep(secret, CURRENT, STEP);
    const payload = buildQrPayload({ credentialId: id, code, vehicleId });

    const result = await verifyQr(payload, deps);
    expect(result).toEqual({
      valid: true,
      userId: "user-1",
      credentialId: id,
      timeStep: CURRENT,
      vehicleId,
    });
  });

  it("rechaza con TAMPERED un QR con vehículo válido si el código TOTP no corresponde", async () => {
    const { deps, id } = await setup();
    const payload = buildQrPayload({
      credentialId: id,
      code: "000000",
      vehicleId: "11111111-1111-4111-8111-111111111111",
    });
    expect(await verifyQr(payload, deps)).toEqual({ valid: false, reason: "TAMPERED" });
  });
});
