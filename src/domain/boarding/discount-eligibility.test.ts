import { describe, expect, it } from "vitest";

import { BoardingError } from "./boarding";
import {
  isActiveDiscountedBoarding,
  resolveDiscountForBoarding,
  resolvePhysicalCredentialDiscount,
} from "./discount-eligibility";

const NOW = new Date("2026-12-04T18:00:00.000Z");
const ACTIVE_DISCOUNT = {
  type: "STUDENT" as const,
  status: "APPROVED" as const,
  validUntil: new Date("2027-06-30T00:00:00.000Z"),
};

describe("discount-eligibility", () => {
  it("detecta cuándo un abordaje mantiene ocupado el descuento", () => {
    expect(
      isActiveDiscountedBoarding({
        boardingStatus: "BOARDED",
        fareCategory: "STUDENT",
        departureStatus: "IN_TRANSIT",
      }),
    ).toBe(true);
    expect(
      isActiveDiscountedBoarding({
        boardingStatus: "BOARDED",
        fareCategory: "INAPAM",
        departureStatus: "BOARDING",
      }),
    ).toBe(true);
    expect(
      isActiveDiscountedBoarding({
        boardingStatus: "CANCELLED",
        fareCategory: "STUDENT",
        departureStatus: "BOARDING",
      }),
    ).toBe(false);
    expect(
      isActiveDiscountedBoarding({
        boardingStatus: "BOARDED",
        fareCategory: "STUDENT",
        departureStatus: "FINISHED",
      }),
    ).toBe(false);
    expect(
      isActiveDiscountedBoarding({
        boardingStatus: "BOARDED",
        fareCategory: "STUDENT",
        departureStatus: "CANCELLED",
      }),
    ).toBe(false);
    expect(
      isActiveDiscountedBoarding({
        boardingStatus: "BOARDED",
        fareCategory: "GENERAL",
        departureStatus: "IN_TRANSIT",
      }),
    ).toBe(false);
  });

  it("aplica el descuento si está vigente y no hay otro abordaje con descuento en curso", () => {
    expect(
      resolveDiscountForBoarding({
        discount: ACTIVE_DISCOUNT,
        hasActiveDiscountedBoarding: false,
        vesselKind: "BOAT",
        at: NOW,
      }),
    ).toEqual({ effectiveDiscount: ACTIVE_DISCOUNT, discountAlreadyInUse: false });
  });

  it("cobra tarifa general y marca discountAlreadyInUse si ya tiene un viaje con descuento en curso", () => {
    expect(
      resolveDiscountForBoarding({
        discount: ACTIVE_DISCOUNT,
        hasActiveDiscountedBoarding: true,
        vesselKind: "BOAT",
        at: NOW,
      }),
    ).toEqual({ effectiveDiscount: null, discountAlreadyInUse: true });
  });

  it("no marca discountAlreadyInUse si el descuento está vencido o no existe", () => {
    expect(
      resolveDiscountForBoarding({
        discount: {
          type: "STUDENT",
          status: "APPROVED",
          validUntil: new Date("2026-01-01T00:00:00.000Z"),
        },
        hasActiveDiscountedBoarding: true,
        vesselKind: "BOAT",
        at: NOW,
      }),
    ).toEqual({ effectiveDiscount: null, discountAlreadyInUse: false });

    expect(
      resolveDiscountForBoarding({
        discount: null,
        hasActiveDiscountedBoarding: true,
        vesselKind: "BOAT",
        at: NOW,
      }),
    ).toEqual({ effectiveDiscount: null, discountAlreadyInUse: false });
  });

  it("no altera la tarifa en transbordador", () => {
    expect(
      resolveDiscountForBoarding({
        discount: ACTIVE_DISCOUNT,
        hasActiveDiscountedBoarding: true,
        vesselKind: "FERRY",
        at: NOW,
      }),
    ).toEqual({ effectiveDiscount: ACTIVE_DISCOUNT, discountAlreadyInUse: false });
  });

  it("resuelve el descuento por credencial física en Lancha cuando no hay descuento de la app", () => {
    const res = resolvePhysicalCredentialDiscount({
      requested: "INAPAM",
      appDiscountActive: false,
      vesselKind: "BOAT",
      hasActiveDiscountedBoarding: false,
      at: NOW,
    });
    expect(res.discountAlreadyInUse).toBe(false);
    expect(res.discount).toMatchObject({ type: "INAPAM", status: "APPROVED" });
    expect(res.discount?.validUntil).toBeInstanceOf(Date);
  });

  it("ignora la credencial física si no se solicitó o si ya hay descuento activo en la app", () => {
    expect(
      resolvePhysicalCredentialDiscount({
        requested: null,
        appDiscountActive: false,
        vesselKind: "BOAT",
        hasActiveDiscountedBoarding: false,
        at: NOW,
      }),
    ).toEqual({ discount: null, discountAlreadyInUse: false });

    expect(
      resolvePhysicalCredentialDiscount({
        requested: "STUDENT",
        appDiscountActive: true,
        vesselKind: "BOAT",
        hasActiveDiscountedBoarding: false,
        at: NOW,
      }),
    ).toEqual({ discount: null, discountAlreadyInUse: false });
  });

  it("rechaza la credencial física en Transbordador", () => {
    expect(() =>
      resolvePhysicalCredentialDiscount({
        requested: "STUDENT",
        appDiscountActive: false,
        vesselKind: "FERRY",
        hasActiveDiscountedBoarding: false,
        at: NOW,
      }),
    ).toThrowError(BoardingError);
  });

  it("si el descuento ya está en uso, la credencial física cobra tarifa normal y avisa", () => {
    expect(
      resolvePhysicalCredentialDiscount({
        requested: "STUDENT",
        appDiscountActive: false,
        vesselKind: "BOAT",
        hasActiveDiscountedBoarding: true,
        at: NOW,
      }),
    ).toEqual({ discount: null, discountAlreadyInUse: true });
  });
});
