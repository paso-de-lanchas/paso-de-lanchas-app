import { describe, expect, it } from "vitest";

import { DomainError } from "@/domain/shared/domain-error";

import { assessTicketOfficeCancellation, assertCanCancelBoarding } from "./boarding-cancellation";

describe("cancelación de abordajes en taquilla", () => {
  it("permite cancelar con devolución cuando la salida aborda o está en fila (apartado)", () => {
    expect(assessTicketOfficeCancellation("BOARDED", "BOARDING")).toEqual({ refund: true });
    expect(assessTicketOfficeCancellation("BOARDED", "QUEUED")).toEqual({ refund: true });
    expect(() => assertCanCancelBoarding("BOARDED", "BOARDING")).not.toThrow();
  });

  it("permite cancelar sin devolución cuando el abordaje ya cerró", () => {
    expect(assessTicketOfficeCancellation("BOARDED", "BOARDING_CLOSED")).toEqual({
      refund: false,
    });
    expect(() => assertCanCancelBoarding("BOARDED", "BOARDING_CLOSED")).not.toThrow();
  });

  it.each(["IN_TRANSIT", "FINISHED"])("rechaza cancelar cuando la salida está %s", (status) => {
    expect(() => assessTicketOfficeCancellation("BOARDED", status)).toThrow(DomainError);
    try {
      assessTicketOfficeCancellation("BOARDED", status);
    } catch (err) {
      expect((err as DomainError).code).toBe("DEPARTURE_ALREADY_STARTED");
    }
  });

  it("rechaza cancelar cuando la salida ya fue cancelada", () => {
    expect(() => assessTicketOfficeCancellation("BOARDED", "CANCELLED")).toThrow(DomainError);
    try {
      assessTicketOfficeCancellation("BOARDED", "CANCELLED");
    } catch (err) {
      expect((err as DomainError).code).toBe("DEPARTURE_NOT_ACTIVE");
    }
  });

  it("rechaza cancelar un abordaje que ya no está activo", () => {
    expect(() => assertCanCancelBoarding("CANCELLED", "BOARDING")).toThrow(
      "Este abordaje ya fue cancelado o reasignado.",
    );
    expect(() => assertCanCancelBoarding("REASSIGNED", "BOARDING")).toThrow(
      "Este abordaje ya fue cancelado o reasignado.",
    );
  });

  it("en transbordador permite cancelar sin devolución solo mientras aborda", () => {
    expect(assessTicketOfficeCancellation("BOARDED", "BOARDING", "FERRY")).toEqual({
      refund: false,
    });
    expect(() => assertCanCancelBoarding("BOARDED", "BOARDING", "FERRY")).not.toThrow();
  });

  it.each(["BOARDING_CLOSED", "QUEUED"])(
    "en transbordador rechaza cancelar cuando la salida está %s",
    (status) => {
      expect(() => assessTicketOfficeCancellation("BOARDED", status, "FERRY")).toThrow(DomainError);
      try {
        assessTicketOfficeCancellation("BOARDED", status, "FERRY");
      } catch (err) {
        expect((err as DomainError).code).toBe("FERRY_ONLY_WHILE_BOARDING");
      }
    },
  );

  it.each(["IN_TRANSIT", "FINISHED"])(
    "en transbordador rechaza cancelar cuando la salida está %s",
    (status) => {
      expect(() => assessTicketOfficeCancellation("BOARDED", status, "FERRY")).toThrow(DomainError);
      try {
        assessTicketOfficeCancellation("BOARDED", status, "FERRY");
      } catch (err) {
        expect((err as DomainError).code).toBe("DEPARTURE_ALREADY_STARTED");
      }
    },
  );
});
