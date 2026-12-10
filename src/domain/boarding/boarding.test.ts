import { describe, expect, it } from "vitest";

import { Money } from "@/domain/shared/money";

import {
  assertEnoughBalance,
  assertSeatAvailable,
  assertSeatsAvailable,
  assertVehicleSpace,
  BoardingError,
  formatSeatList,
  formatSeatRange,
  isFullAfterBoarding,
  lowestFreeSeats,
  MAX_QR_TICKETS,
  remainingQrTickets,
} from "./boarding";

function codeOf(fn: () => unknown): string | undefined {
  try {
    fn();
  } catch (error) {
    return (error as BoardingError).code;
  }
  return undefined;
}

describe("reglas del abordaje", () => {
  it("solo aborda una salida en estado BOARDING", () => {
    for (const status of ["QUEUED", "BOARDING_CLOSED", "IN_TRANSIT", "FINISHED", "CANCELLED"]) {
      expect(
        codeOf(() => assertSeatAvailable({ status, passengerCapacity: 10, occupiedSeats: 0 })),
      ).toBe("NO_DEPARTURE_BOARDING");
    }
    expect(() =>
      assertSeatAvailable({ status: "BOARDING", passengerCapacity: 10, occupiedSeats: 9 }),
    ).not.toThrow();
  });

  it("nunca deja pasar de la capacidad (cero sobreventa)", () => {
    expect(
      codeOf(() =>
        assertSeatAvailable({ status: "BOARDING", passengerCapacity: 10, occupiedSeats: 10 }),
      ),
    ).toBe("DEPARTURE_FULL");
    // Aunque el dato llegara inconsistente (más ocupados que lugares), se rechaza.
    expect(
      codeOf(() =>
        assertSeatAvailable({ status: "BOARDING", passengerCapacity: 10, occupiedSeats: 11 }),
      ),
    ).toBe("DEPARTURE_FULL");
  });

  it("detecta cuando el abordaje llena la salida", () => {
    expect(
      isFullAfterBoarding({ status: "BOARDING", passengerCapacity: 3, occupiedSeats: 2 }),
    ).toBe(true);
    expect(
      isFullAfterBoarding({ status: "BOARDING", passengerCapacity: 3, occupiedSeats: 1 }),
    ).toBe(false);
  });

  it("exige espacio libre para el tipo de vehículo", () => {
    expect(codeOf(() => assertVehicleSpace(null, "Automóvil"))).toBe("VEHICLE_SPACE_FULL");
    expect(codeOf(() => assertVehicleSpace({ capacity: 2, occupied: 2 }, "Automóvil"))).toBe(
      "VEHICLE_SPACE_FULL",
    );
    expect(() => assertVehicleSpace({ capacity: 2, occupied: 1 }, "Automóvil")).not.toThrow();
  });

  it("con saldo insuficiente dice exactamente cuánto falta", () => {
    try {
      assertEnoughBalance(Money.fromPesos("3.50"), Money.fromPesos("10.00"));
      expect.unreachable();
    } catch (error) {
      const boardingError = error as BoardingError;
      expect(boardingError).toBeInstanceOf(BoardingError);
      expect(boardingError.code).toBe("INSUFFICIENT_BALANCE");
      expect(boardingError.details).toEqual({
        balanceCents: 350,
        fareCents: 1000,
        shortfallCents: 650,
      });
      expect(boardingError.message).toContain("6.50");
    }
    expect(() =>
      assertEnoughBalance(Money.fromPesos("10.00"), Money.fromPesos("10.00")),
    ).not.toThrow();
  });

  it("verifica cupo para varios boletos y casos límite (0, 5, 6 y cupo justo)", () => {
    expect(MAX_QR_TICKETS).toBe(5);

    expect(
      codeOf(() =>
        assertSeatsAvailable({ status: "BOARDING", passengerCapacity: 10, occupiedSeats: 0 }, 0),
      ),
    ).toBe("INVALID_TICKET_COUNT");
    expect(
      codeOf(() =>
        assertSeatsAvailable({ status: "BOARDING", passengerCapacity: 10, occupiedSeats: 0 }, 6),
      ),
    ).toBe("INVALID_TICKET_COUNT");
    expect(
      codeOf(() =>
        assertSeatsAvailable({ status: "BOARDING", passengerCapacity: 10, occupiedSeats: 0 }, 1.5),
      ),
    ).toBe("INVALID_TICKET_COUNT");

    // Cupo justo para 5 boletos.
    expect(() =>
      assertSeatsAvailable({ status: "BOARDING", passengerCapacity: 10, occupiedSeats: 5 }, 5),
    ).not.toThrow();

    // Quedan 2 lugares y piden 3: NOT_ENOUGH_SEATS con mensaje exacto.
    try {
      assertSeatsAvailable({ status: "BOARDING", passengerCapacity: 10, occupiedSeats: 8 }, 3);
      expect.unreachable();
    } catch (error) {
      const boardingError = error as BoardingError;
      expect(boardingError.code).toBe("NOT_ENOUGH_SEATS");
      expect(boardingError.message).toBe("Solo quedan 2 lugares.");
      expect(boardingError.details).toEqual({ available: 2, requested: 3 });
    }

    // Queda 1 lugar y piden 2.
    try {
      assertSeatsAvailable({ status: "BOARDING", passengerCapacity: 10, occupiedSeats: 9 }, 2);
      expect.unreachable();
    } catch (error) {
      const boardingError = error as BoardingError;
      expect(boardingError.code).toBe("NOT_ENOUGH_SEATS");
      expect(boardingError.message).toBe("Solo queda 1 lugar.");
    }
  });

  it("detecta cuando varios boletos llenan la salida", () => {
    expect(
      isFullAfterBoarding({ status: "BOARDING", passengerCapacity: 10, occupiedSeats: 7 }, 3),
    ).toBe(true);
    expect(
      isFullAfterBoarding({ status: "BOARDING", passengerCapacity: 10, occupiedSeats: 6 }, 3),
    ).toBe(false);
  });

  it("formatea listas y rangos de lugares en español", () => {
    expect(formatSeatList([])).toBe("");
    expect(formatSeatList([12])).toBe("12");
    expect(formatSeatList([12, 13])).toBe("12 y 13");
    expect(formatSeatList([12, 13, 14])).toBe("12, 13 y 14");
    expect(formatSeatList([4, 9, 12])).toBe("4, 9 y 12");

    expect(formatSeatRange([12])).toBe("12");
    expect(formatSeatRange([12, 13, 14])).toBe("12–14");
    expect(formatSeatRange([12, 14])).toBe("12 y 14");
    expect(formatSeatRange([4, 9, 12])).toBe("4, 9 y 12");
  });

  it("lowestFreeSeats asigna los lugares libres más bajos empezando en 1", () => {
    expect(lowestFreeSeats([], 1)).toEqual([1]);
    expect(lowestFreeSeats([], 3)).toEqual([1, 2, 3]);
    expect(lowestFreeSeats([1, 2, 3, 5, 6], 3)).toEqual([4, 7, 8]);
    expect(lowestFreeSeats([2, 4, 1], 2)).toEqual([3, 5]);
    // Con huecos y capacidad exacta: 40/40, se cancela el 4 → el siguiente recibe el 4.
    const fullMinus4 = Array.from({ length: 40 }, (_, i) => i + 1).filter((n) => n !== 4);
    expect(lowestFreeSeats(fullMinus4, 1, 40)).toEqual([4]);
  });

  it("lowestFreeSeats respeta la capacidad y rechaza entradas inválidas", () => {
    expect(codeOf(() => lowestFreeSeats([1, 2, 3], 2, 4))).toBe("NOT_ENOUGH_SEATS");
    expect(codeOf(() => lowestFreeSeats([1, 2, 3, 4], 1, 4))).toBe("NOT_ENOUGH_SEATS");

    expect(() => lowestFreeSeats([], 0)).toThrow();
    expect(() => lowestFreeSeats([], -1)).toThrow();
    expect(() => lowestFreeSeats([], 1.5)).toThrow();
    expect(() => lowestFreeSeats([0], 1)).toThrow();
    expect(() => lowestFreeSeats([-2], 1)).toThrow();
    expect(() => lowestFreeSeats([1.5], 1)).toThrow();
    expect(() => lowestFreeSeats([], 1, 0)).toThrow();
    expect(() => lowestFreeSeats([], 1, -5)).toThrow();
  });

  it("remainingQrTickets calcula cuántos boletos faltan para llegar al máximo por salida", () => {
    expect(remainingQrTickets(0)).toBe(5);
    expect(remainingQrTickets(2)).toBe(3);
    expect(remainingQrTickets(5)).toBe(0);
    expect(remainingQrTickets(7)).toBe(0);
    expect(() => remainingQrTickets(-1)).toThrow();
    expect(() => remainingQrTickets(1.5)).toThrow();
  });
});
