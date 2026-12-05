import { isDiscountActive } from "@/domain/account/discount";
import type { FareCategory, VesselKind } from "@/domain/fares/fare";
import type { PassengerDiscount } from "@/domain/fares/fare-strategy";

export const DISCOUNT_IN_USE_NOTICE =
  "Descuento ya en uso en otro viaje en curso; se cobró tarifa general";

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
