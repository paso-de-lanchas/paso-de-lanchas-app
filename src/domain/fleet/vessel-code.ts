import type { VesselKind } from "./vessel";

/**
 * Reglas de códigos de flota con patrón fijo:
 * - Lanchas: `L-01` a `L-99`
 * - Transbordadores: `T-01` a `T-99`
 */

const BOAT_CODE_PATTERN = /^L-(0[1-9]|[1-9]\d)$/;
const FERRY_CODE_PATTERN = /^T-(0[1-9]|[1-9]\d)$/;

export function vesselCodePrefix(kind: VesselKind): "L" | "T" {
  return kind === "BOAT" ? "L" : "T";
}

export function isValidVesselCode(code: string, kind: VesselKind): boolean {
  const normalized = code.trim().toUpperCase();
  return kind === "BOAT" ? BOAT_CODE_PATTERN.test(normalized) : FERRY_CODE_PATTERN.test(normalized);
}

export function invalidVesselCodeMessage(kind: VesselKind): string {
  return kind === "BOAT"
    ? "El código de una lancha debe tener el formato L-01 a L-99."
    : "El código de un transbordador debe tener el formato T-01 a T-99.";
}

/**
 * Devuelve los siguientes códigos libres en orden (rellenando huecos: si existen L-01 y L-03,
 * el primero libre es L-02).
 */
export function nextFreeVesselCodes(
  kind: VesselKind,
  usedCodes: Iterable<string>,
  count = 10,
): string[] {
  const used = new Set<string>();
  for (const code of usedCodes) {
    used.add(code.trim().toUpperCase());
  }

  const prefix = vesselCodePrefix(kind);
  const free: string[] = [];
  for (let n = 1; n <= 99 && free.length < count; n += 1) {
    const candidate = `${prefix}-${String(n).padStart(2, "0")}`;
    if (!used.has(candidate)) {
      free.push(candidate);
    }
  }
  return free;
}
