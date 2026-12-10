import { describe, expect, it } from "vitest";

import { DomainError } from "@/domain/shared/domain-error";

import { assessReopenBoarding, canReopenDeparture, requeueAtFront } from "./reopen-boarding";

describe("reopen-boarding", () => {
  describe("canReopenDeparture", () => {
    it("es true solo para BOARDING_CLOSED con lugares disponibles", () => {
      expect(
        canReopenDeparture({ status: "BOARDING_CLOSED", occupiedSeats: 10, passengerCapacity: 40 }),
      ).toBe(true);
      expect(
        canReopenDeparture({ status: "BOARDING_CLOSED", occupiedSeats: 40, passengerCapacity: 40 }),
      ).toBe(false);
      expect(
        canReopenDeparture({ status: "BOARDING", occupiedSeats: 10, passengerCapacity: 40 }),
      ).toBe(false);
      expect(
        canReopenDeparture({ status: "IN_TRANSIT", occupiedSeats: 10, passengerCapacity: 40 }),
      ).toBe(false);
    });
  });

  describe("assessReopenBoarding", () => {
    it("permite reabrir cuando no hay otra salida abordando", () => {
      const decision = assessReopenBoarding({
        departure: { status: "BOARDING_CLOSED", occupiedSeats: 5, passengerCapacity: 40 },
        otherBoarding: null,
      });
      expect(decision).toEqual({ ok: true, demoteDepartureId: null });
    });

    it("permite reabrir y devuelve el ID de la otra salida abordando si está vacía", () => {
      const decision = assessReopenBoarding({
        departure: { status: "BOARDING_CLOSED", occupiedSeats: 12, passengerCapacity: 40 },
        otherBoarding: {
          id: "dep-other",
          vesselName: "Lancha 2",
          vesselCode: "L-02",
          passengerCount: 0,
        },
      });
      expect(decision).toEqual({ ok: true, demoteDepartureId: "dep-other" });
    });

    it("rechaza con singular si la otra salida abordando tiene 1 pasajero", () => {
      expect(() =>
        assessReopenBoarding({
          departure: { status: "BOARDING_CLOSED", occupiedSeats: 10, passengerCapacity: 40 },
          otherBoarding: {
            id: "dep-other",
            vesselName: "Lancha 2",
            vesselCode: "L-02",
            passengerCount: 1,
          },
        }),
      ).toThrowError(
        new DomainError(
          "NEXT_BOARDING_HAS_PASSENGERS",
          "No se puede reabrir: Lancha 2 (L-02) ya está abordando con 1 pasajero. Cierra o cancela ese abordaje primero.",
        ),
      );
    });

    it("rechaza con plural si la otra salida abordando tiene varios pasajeros", () => {
      try {
        assessReopenBoarding({
          departure: { status: "BOARDING_CLOSED", occupiedSeats: 10, passengerCapacity: 40 },
          otherBoarding: {
            id: "dep-other",
            vesselName: "Transbordador 1",
            vesselCode: "T-01",
            passengerCount: 4,
          },
        });
        expect.unreachable("Debió lanzar DomainError");
      } catch (err) {
        expect(err).toBeInstanceOf(DomainError);
        expect((err as DomainError).code).toBe("NEXT_BOARDING_HAS_PASSENGERS");
        expect((err as DomainError).message).toBe(
          "No se puede reabrir: Transbordador 1 (T-01) ya está abordando con 4 pasajeros. Cierra o cancela ese abordaje primero.",
        );
      }
    });

    it("rechaza si la embarcación ya está llena", () => {
      try {
        assessReopenBoarding({
          departure: { status: "BOARDING_CLOSED", occupiedSeats: 40, passengerCapacity: 40 },
          otherBoarding: null,
        });
        expect.unreachable("Debió lanzar DomainError");
      } catch (err) {
        expect(err).toBeInstanceOf(DomainError);
        expect((err as DomainError).code).toBe("DEPARTURE_FULL");
        expect((err as DomainError).message).toBe(
          "La embarcación ya está llena; no se puede reabrir el abordaje.",
        );
      }
    });

    it("rechaza con TRIP_ALREADY_STARTED si el viaje está IN_TRANSIT o FINISHED", () => {
      for (const status of ["IN_TRANSIT", "FINISHED"] as const) {
        try {
          assessReopenBoarding({
            departure: { status, occupiedSeats: 10, passengerCapacity: 40 },
            otherBoarding: null,
          });
          expect.unreachable("Debió lanzar DomainError");
        } catch (err) {
          expect(err).toBeInstanceOf(DomainError);
          expect((err as DomainError).code).toBe("TRIP_ALREADY_STARTED");
          expect((err as DomainError).message).toBe(
            "El viaje ya inició; no se puede reabrir el abordaje.",
          );
        }
      }
    });

    it("rechaza con INVALID_DEPARTURE_TRANSITION en otros estados", () => {
      for (const status of ["QUEUED", "BOARDING", "CANCELLED"] as const) {
        try {
          assessReopenBoarding({
            departure: { status, occupiedSeats: 0, passengerCapacity: 40 },
            otherBoarding: null,
          });
          expect.unreachable("Debió lanzar DomainError");
        } catch (err) {
          expect(err).toBeInstanceOf(DomainError);
          expect((err as DomainError).code).toBe("INVALID_DEPARTURE_TRANSITION");
          expect((err as DomainError).message).toBe(
            "Solo se puede reabrir una salida con el abordaje cerrado.",
          );
        }
      }
    });
  });

  describe("requeueAtFront", () => {
    it("devuelve arreglo vacío si no hay salidas en fila", () => {
      expect(requeueAtFront([])).toEqual([]);
    });

    it("renumera las salidas existentes empezando en la posición 2", () => {
      expect(requeueAtFront([{ id: "dep-a" }, { id: "dep-b" }, { id: "dep-c" }])).toEqual([
        { id: "dep-a", queuePosition: 2 },
        { id: "dep-b", queuePosition: 3 },
        { id: "dep-c", queuePosition: 4 },
      ]);
    });
  });
});
