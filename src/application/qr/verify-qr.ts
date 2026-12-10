import { z } from "zod";

import { parseQrPayload, timeStepAt } from "@/domain/qr/qr-payload";

import type { QrCredentialRepository } from "./ports";

const TOLERANCE = 1; // pasos hacia cada lado (±30 s con ventanas de 30 s)
const EXPIRED_LOOKBACK_STEPS = 20; // últimos 20 pasos anteriores (≈ 10 min con pasos de 30 s)

// Entrada de la función: texto no vacío y de largo acotado.
const rawSchema = z.string().min(1).max(200);

export type VerifyQrDeps = {
  repository: QrCredentialRepository;
  /** Ya viene con la clave aplicada: (stored) => decryptSecret(stored, QR_SIGNING_SECRET) */
  decryptSecret: (stored: string) => string;
  codeFor: (secret: string, timeStep: number, stepSeconds: number) => Promise<string>;
  /** Reloj inyectado, en milisegundos (en producción: Date.now). */
  now: () => number;
  stepSeconds: number;
};

export type QrRejectReason = "MALFORMED" | "TAMPERED" | "EXPIRED" | "REVOKED";

export type VerifyQrResult =
  | { valid: true; userId: string; credentialId: string; timeStep: number; vehicleId?: string }
  | { valid: false; reason: QrRejectReason };

/**
 * Verifica el contenido de un QR escaneado.
 *
 * NO marca el código como usado: el "QR de un solo uso" lo hace el abordaje
 * guardando `credentialId` + `timeStep` dentro de su transacción.
 * El motivo de rechazo solo lo ve personal autenticado en taquilla (el pasajero nunca recibe
 * esta respuesta), para orientar con claridad si el código venció, fue revocado o está alterado.
 */
export async function verifyQr(raw: unknown, deps: VerifyQrDeps): Promise<VerifyQrResult> {
  const input = rawSchema.safeParse(raw);
  if (!input.success) return { valid: false, reason: "MALFORMED" };

  const payload = parseQrPayload(input.data);
  if (!payload) return { valid: false, reason: "MALFORMED" };

  const credential = await deps.repository.findById(payload.credentialId);
  if (!credential) return { valid: false, reason: "TAMPERED" };
  if (credential.revokedAt !== null) return { valid: false, reason: "REVOKED" };

  let secret: string;
  try {
    secret = deps.decryptSecret(credential.encryptedSecret);
  } catch {
    return { valid: false, reason: "TAMPERED" }; // dato corrupto o clave equivocada
  }

  const current = timeStepAt(deps.now(), deps.stepSeconds);
  let matched: number | null = null;
  let matchedExpired = false;

  // Siempre se calculan todos los candidatos (ventana vigente ±1 y los últimos 20 pasos)
  // sin atajos que dependan de si hay coincidencia, para no abrir un canal de tiempo.
  for (let offset = -EXPIRED_LOOKBACK_STEPS; offset <= TOLERANCE; offset++) {
    const candidate = current + offset;
    const expected = await deps.codeFor(secret, candidate, deps.stepSeconds);
    if (expected === payload.code) {
      if (offset >= -TOLERANCE && offset <= TOLERANCE) {
        if (matched === null) matched = candidate;
      } else {
        matchedExpired = true;
      }
    }
  }

  if (matched !== null) {
    return {
      valid: true,
      userId: credential.userId,
      credentialId: credential.id,
      timeStep: matched,
      ...(payload.vehicleId ? { vehicleId: payload.vehicleId } : {}),
    };
  }
  if (matchedExpired) return { valid: false, reason: "EXPIRED" };
  return { valid: false, reason: "TAMPERED" };
}
