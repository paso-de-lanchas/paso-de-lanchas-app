import { describe, expect, it } from "vitest";

import { DomainError } from "@/domain/shared/domain-error";

import { BoardingError, MAX_QR_TICKETS } from "./boarding";
import { maxQrTicketsWithOverflow, splitTicketsAcrossDepartures } from "./overflow-tickets";

function errorOf(fn: () => unknown): BoardingError {
  try {
    fn();
  } catch (error) {
    return error as BoardingError;
  }
  throw new Error("se esperaba un error");
}

describe("splitTicketsAcrossDepartures", () => {
  it("si todos caben en la lancha actual no aparta ninguno en la siguiente", () => {
    expect(
      splitTicketsAcrossDepartures({
        requested: 2,
        currentAvailable: 2,
        next: { available: 10 },
      }),
    ).toEqual({ current: 2, reserved: 0 });

    expect(
      splitTicketsAcrossDepartures({
        requested: 2,
        currentAvailable: 5,
        next: null,
      }),
    ).toEqual({ current: 2, reserved: 0 });
  });

  it("reparte el excedente en la siguiente lancha confirmada cuando cabe completo", () => {
    expect(
      splitTicketsAcrossDepartures({
        requested: 3,
        currentAvailable: 2,
        next: { available: 5 },
      }),
    ).toEqual({ current: 2, reserved: 1 });

    expect(
      splitTicketsAcrossDepartures({
        requested: 5,
        currentAvailable: 1,
        next: { available: 4 },
      }),
    ).toEqual({ current: 1, reserved: 4 });
  });

  it("lanza NOT_ENOUGH_SEATS si no hay siguiente lancha confirmada", () => {
    const err = errorOf(() =>
      splitTicketsAcrossDepartures({
        requested: 3,
        currentAvailable: 2,
        next: null,
      }),
    );
    expect(err).toBeInstanceOf(DomainError);
    expect(err.code).toBe("NOT_ENOUGH_SEATS");
    expect(err.message).toBe("Solo quedan 2 lugares.");
  });

  it("lanza NOT_ENOUGH_SEATS si la siguiente lancha no tiene cupo para todo el excedente", () => {
    const err = errorOf(() =>
      splitTicketsAcrossDepartures({
        requested: 4,
        currentAvailable: 1,
        next: { available: 2 },
      }),
    );
    expect(err.code).toBe("NOT_ENOUGH_SEATS");
    expect(err.message).toBe("Solo queda 1 lugar.");
  });

  it("lanza DEPARTURE_FULL si la lancha actual no tiene ningún lugar libre", () => {
    const err = errorOf(() =>
      splitTicketsAcrossDepartures({
        requested: 1,
        currentAvailable: 0,
        next: { available: 10 },
      }),
    );
    expect(err.code).toBe("DEPARTURE_FULL");
  });

  it("valida cantidad de boletos entre 1 y MAX_QR_TICKETS", () => {
    for (const bad of [0, -1, MAX_QR_TICKETS + 1, 2.5]) {
      const err = errorOf(() =>
        splitTicketsAcrossDepartures({
          requested: bad,
          currentAvailable: 5,
          next: { available: 5 },
        }),
      );
      expect(err.code).toBe("INVALID_TICKET_COUNT");
    }
  });
});

describe("maxQrTicketsWithOverflow", () => {
  it("suma lugares actuales y de la siguiente lancha con tope en MAX_QR_TICKETS", () => {
    expect(maxQrTicketsWithOverflow({ currentAvailable: 2, next: { available: 5 } })).toBe(5);
    expect(maxQrTicketsWithOverflow({ currentAvailable: 2, next: { available: 1 } })).toBe(3);
    expect(maxQrTicketsWithOverflow({ currentAvailable: 2, next: null })).toBe(2);
    expect(maxQrTicketsWithOverflow({ currentAvailable: 2, next: { available: 0 } })).toBe(2);
    expect(maxQrTicketsWithOverflow({ currentAvailable: 10, next: null })).toBe(MAX_QR_TICKETS);
  });

  it("devuelve 0 si la lancha actual no tiene lugares libres", () => {
    expect(maxQrTicketsWithOverflow({ currentAvailable: 0, next: { available: 10 } })).toBe(0);
    expect(maxQrTicketsWithOverflow({ currentAvailable: -1, next: { available: 5 } })).toBe(0);
  });
});
