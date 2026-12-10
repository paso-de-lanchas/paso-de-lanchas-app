import { describe, expect, it } from "vitest";

import { DomainError } from "@/domain/shared/domain-error";

import { passengerCancellationPolicy, pickBoardingsToCancel } from "./passenger-cancellation";

describe("passengerCancellationPolicy", () => {
  it("permite cancelar con reembolso en lancha abordando o en fila (apartado)", () => {
    expect(
      passengerCancellationPolicy({ vesselKind: "BOAT", departureStatus: "BOARDING" }),
    ).toEqual({ allowed: true, refund: true });
    expect(passengerCancellationPolicy({ vesselKind: "BOAT", departureStatus: "QUEUED" })).toEqual({
      allowed: true,
      refund: true,
    });
  });

  it("permite cancelar sin reembolso en lancha con abordaje cerrado", () => {
    expect(
      passengerCancellationPolicy({ vesselKind: "BOAT", departureStatus: "BOARDING_CLOSED" }),
    ).toEqual({ allowed: true, refund: false });
  });

  it("permite cancelar sin reembolso en transbordador solo mientras aborda", () => {
    expect(
      passengerCancellationPolicy({ vesselKind: "FERRY", departureStatus: "BOARDING" }),
    ).toEqual({ allowed: true, refund: false });
  });

  it("rechaza transbordador con abordaje cerrado o en fila", () => {
    for (const departureStatus of ["BOARDING_CLOSED", "QUEUED"]) {
      expect(passengerCancellationPolicy({ vesselKind: "FERRY", departureStatus })).toEqual({
        allowed: false,
        code: "FERRY_ONLY_WHILE_BOARDING",
        message: "En el transbordador solo puedes cancelar mientras está abordando.",
      });
    }
  });

  it("rechaza salidas en tránsito o finalizadas en lancha y transbordador", () => {
    for (const vesselKind of ["BOAT", "FERRY"] as const) {
      for (const departureStatus of ["IN_TRANSIT", "FINISHED"]) {
        expect(passengerCancellationPolicy({ vesselKind, departureStatus })).toEqual({
          allowed: false,
          code: "DEPARTURE_ALREADY_STARTED",
          message: "El viaje ya inició; ya no se pueden cancelar boletos.",
        });
      }
    }
  });

  it("rechaza salidas canceladas en lancha y transbordador", () => {
    for (const vesselKind of ["BOAT", "FERRY"] as const) {
      expect(
        passengerCancellationPolicy({ vesselKind, departureStatus: "CANCELLED" }),
      ).toMatchObject({
        allowed: false,
        code: "DEPARTURE_NOT_ACTIVE",
      });
    }
  });
});

describe("pickBoardingsToCancel", () => {
  it("cancela primero el más barato (descuento) y a igual precio el lugar más alto", () => {
    const active = [
      { id: "b-discount", amountCents: 500, seatNumber: 1 },
      { id: "b-gen-2", amountCents: 1000, seatNumber: 2 },
      { id: "b-gen-3", amountCents: 1000, seatNumber: 3 },
    ];

    expect(pickBoardingsToCancel(active, 1).map((b) => b.id)).toEqual(["b-discount"]);
    expect(pickBoardingsToCancel(active, 2).map((b) => b.id)).toEqual(["b-discount", "b-gen-3"]);
    expect(pickBoardingsToCancel(active, 3).map((b) => b.id)).toEqual([
      "b-discount",
      "b-gen-3",
      "b-gen-2",
    ]);
  });

  it("lanza INVALID_TICKET_COUNT si count es inválido o excede los activos", () => {
    const active = [{ id: "b1", amountCents: 1000, seatNumber: 1 }];
    for (const bad of [0, -1, 2, 1.5]) {
      expect(() => pickBoardingsToCancel(active, bad)).toThrowError(DomainError);
      try {
        pickBoardingsToCancel(active, bad);
      } catch (err) {
        expect((err as DomainError).code).toBe("INVALID_TICKET_COUNT");
      }
    }
  });
});
