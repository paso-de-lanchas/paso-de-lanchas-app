import { isDiscountActive, type DiscountType } from "@/domain/account/discount";
import { BoardingError } from "@/domain/boarding/boarding";
import type { FareCategory, VesselKind } from "@/domain/fares/fare";
import type { PassengerDiscount } from "@/domain/fares/fare-strategy";

export const DISCOUNT_IN_USE_NOTICE =
  "Descuento ya en uso en otro viaje en curso; se cobró tarifa general";

export const PHYSICAL_CREDENTIAL_NOTICE = "Descuento por credencial mostrada en taquilla";

export const DISCOUNTED_FARE_CATEGORIES = ["STUDENT", "INAPAM"] as const;

export function isDiscountedFareCategory(category: FareCategory): boolean {
  return category === "STUDENT" || category === "INAPAM";
}

export function isInProgressDepartureStatus(status: string): boolean {
  return status !== "FINISHED" && status !== "CANCELLED";
}

/**
 * Un abordaje consume el beneficio de descuento mientras no esté cancelado,
 * se haya cobrado con tarifa de descuento (Estudiante/INAPAM) y su viaje no haya terminado.
 */
export function isActiveDiscountedBoarding(input: {
  boardingStatus: string;
  fareCategory: FareCategory;
  departureStatus: string;
}): boolean {
  return (
    input.boardingStatus !== "CANCELLED" &&
    isDiscountedFareCategory(input.fareCategory) &&
    isInProgressDepartureStatus(input.departureStatus)
  );
}

export interface DiscountResolution {
  /** Descuento efectivo a aplicar en la tarifa (null si ya está en uso en otro viaje). */
  effectiveDiscount: PassengerDiscount | null;
  /** true si el pasajero tenía descuento vigente pero se cobró tarifa general por estar en uso. */
  discountAlreadyInUse: boolean;
}

/**
 * Regla del negocio: un pasajero con descuento vigente solo puede tener UN abordaje con
 * descuento a la vez. Mientras tenga uno en un viaje en curso, cualquier otro abordaje suyo
 * en lancha se cobra con tarifa GENERAL. En transbordador la tarifa del vehículo no cambia.
 */
export function resolveDiscountForBoarding(input: {
  discount: PassengerDiscount | null;
  hasActiveDiscountedBoarding: boolean;
  vesselKind: VesselKind;
  at: Date;
}): DiscountResolution {
  const discountActive = input.discount !== null && isDiscountActive(input.discount, input.at);
  if (!discountActive) {
    return { effectiveDiscount: null, discountAlreadyInUse: false };
  }
  if (input.vesselKind !== "BOAT") {
    return { effectiveDiscount: input.discount, discountAlreadyInUse: false };
  }
  if (input.hasActiveDiscountedBoarding) {
    return { effectiveDiscount: null, discountAlreadyInUse: true };
  }
  return { effectiveDiscount: input.discount, discountAlreadyInUse: false };
}

export interface PhysicalCredentialDiscountResolution {
  /** Descuento sintético vigente a aplicar en el boleto del titular, o null si no aplica. */
  discount: PassengerDiscount | null;
  /** true si pidió credencial física pero el titular ya tiene un viaje en curso con descuento. */
  discountAlreadyInUse: boolean;
}

/**
 * Descuento por credencial física mostrada en taquilla:
 * - Solo aplica en Lancha (en Transbordador se rechaza explícitamente).
 * - Si el titular ya tiene un descuento vigente validado en la app, se ignora (se usa el de la app).
 * - Respeta la regla de un solo boleto con descuento por viaje en curso.
 */
export function resolvePhysicalCredentialDiscount(input: {
  requested: DiscountType | null;
  appDiscountActive: boolean;
  vesselKind: VesselKind;
  hasActiveDiscountedBoarding: boolean;
  at?: Date;
}): PhysicalCredentialDiscountResolution {
  if (!input.requested) {
    return { discount: null, discountAlreadyInUse: false };
  }
  if (input.vesselKind !== "BOAT") {
    throw new BoardingError(
      "PHYSICAL_CREDENTIAL_NOT_ALLOWED",
      "El descuento por credencial en taquilla solo aplica en Lancha.",
    );
  }
  if (input.appDiscountActive) {
    return { discount: null, discountAlreadyInUse: false };
  }
  if (input.hasActiveDiscountedBoarding) {
    return { discount: null, discountAlreadyInUse: true };
  }
  const base = input.at ?? new Date();
  return {
    discount: {
      type: input.requested,
      status: "APPROVED",
      validUntil: new Date(base.getTime() + 48 * 60 * 60 * 1000),
    },
    discountAlreadyInUse: false,
  };
}
