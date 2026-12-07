import type { VesselKind } from "@/domain/fleet/vessel";
import { DomainError } from "@/domain/shared/domain-error";

/**
 * Área de operación de un administrador o de una computadora autorizada.
 * `null` representa el área General (opera tanto lanchas como transbordador).
 */
export type StaffArea = VesselKind | null;

/**
 * Dos áreas son incompatibles solo si ambas están especializadas (no nulas) y son distintas.
 * Un administrador General puede operar en una computadora especializada (y hereda su área)
 * y un administrador especializado puede operar en una computadora General (y conserva su área).
 */
export function areasCompatible(userScope: StaffArea, deviceScope: StaffArea): boolean {
  return userScope === null || deviceScope === null || userScope === deviceScope;
}

/**
 * Área efectiva de la sesión: toma la más restrictiva entre el usuario y la computadora.
 * Cuando ambas existen ya se verificó que son iguales.
 */
export function effectiveArea(userScope: StaffArea, deviceScope: StaffArea): StaffArea {
  return userScope ?? deviceScope;
}

/** Indica si el área efectiva puede operar embarcaciones y salidas del tipo indicado. */
export function canOperateKind(area: StaffArea, kind: VesselKind): boolean {
  return area === null || area === kind;
}

/** Exige que el área efectiva permita operar el tipo de embarcación indicado. */
export function assertCanOperateKind(area: StaffArea, kind: VesselKind): void {
  if (canOperateKind(area, kind)) return;
  throw new DomainError(
    "OUT_OF_AREA",
    area === "BOAT"
      ? "Esta computadora solo opera lanchas."
      : "Esta computadora solo opera el transbordador.",
  );
}

/** Etiqueta legible para mostrar en la interfaz y en la bitácora. */
export function areaLabel(area: StaffArea): "General" | "Lanchas" | "Transbordador" {
  if (area === "BOAT") return "Lanchas";
  if (area === "FERRY") return "Transbordador";
  return "General";
}
