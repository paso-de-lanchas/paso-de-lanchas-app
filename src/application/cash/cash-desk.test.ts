import { describe, expect, it, vi } from "vitest";

import { computeCashCut } from "@/domain/cash/cash-cut";
import { DomainError } from "@/domain/shared/domain-error";
import { Money } from "@/domain/shared/money";

import {
  createCloseCashShift,
  createGetCashDesk,
  createGetDayDashboard,
  evaluateBlindCount,
} from "./cash-desk";
import type { CashShiftRepository, CashShiftView } from "./ports";

const now = new Date("2026-12-01T18:00:00.000Z");
const clock = { now: () => now };
const m = (pesos: string, count = 1) => ({ count, amount: Money.fromPesos(pesos) });
const openShift: CashShiftView = {
  id: "shift-1",
  dockName: "Coatzacoalcos",
  openedAt: new Date("2026-12-01T14:00:00.000Z"),
  closedAt: null,
  cut: computeCashCut({
    cashTopUps: m("100.00"),
    ticketSales: m("20.00", 2),
    cashRefunds: m("0", 0),
  }),
};
const closedShift: CashShiftView = {
  ...openShift,
  closedAt: now,
  countedCashCents: 12000,
  differenceCents: 0,
  differenceNote: null,
};

function repo(over: Partial<CashShiftRepository> = {}): CashShiftRepository {
  return {
    findOpenShift: vi.fn().mockResolvedValue(openShift),
    findLastClosedShift: vi.fn().mockResolvedValue(null),
    closeOpenShift: vi.fn().mockResolvedValue(closedShift),
    ...over,
  };
}

describe("arqueo ciego (evaluateBlindCount)", () => {
  it("cuadra cuando el contado coincide con el esperado", () => {
    expect(evaluateBlindCount(12000, 12000, null)).toEqual({
      expectedCents: 12000,
      countedCashCents: 12000,
      differenceCents: 0,
      needsNote: false,
    });
  });

  it("pide nota cuando hay faltante o sobrante sin explicación", () => {
    expect(evaluateBlindCount(12000, 11500, null)).toEqual({
      expectedCents: 12000,
      countedCashCents: 11500,
      differenceCents: -500,
      needsNote: true,
    });
    expect(evaluateBlindCount(12000, 12500, "   ")).toEqual({
      expectedCents: 12000,
      countedCashCents: 12500,
      differenceCents: 500,
      needsNote: true,
    });
  });

  it("permite cerrar con diferencia cuando hay nota explicativa", () => {
    expect(evaluateBlindCount(12000, 11500, "Cambio de más")).toEqual({
      expectedCents: 12000,
      countedCashCents: 11500,
      differenceCents: -500,
      needsNote: false,
    });
  });
});

describe("caja del administrador", () => {
  it("cierra directo cuando el efectivo contado cuadra con el esperado", async () => {
    const r = repo();
    const result = await createCloseCashShift(
      r,
      clock,
    )({
      adminId: "a1",
      deviceId: "d1",
      countedCashCents: 12000,
    });
    expect(result.status).toBe("CLOSED");
    if (result.status === "CLOSED") {
      expect(result.shift.cut.total.toDecimalString()).toBe("120.00");
    }
    expect(r.closeOpenShift).toHaveBeenCalledWith({
      adminId: "a1",
      deviceId: "d1",
      closedAt: now,
      countedCashCents: 12000,
      differenceNote: null,
    });
  });

  it("pide nota y revela esperado cuando el conteo no cuadra y no hay nota", async () => {
    const r = repo();
    const result = await createCloseCashShift(
      r,
      clock,
    )({
      adminId: "a1",
      deviceId: "d1",
      countedCashCents: 11000,
    });
    expect(result).toEqual({
      status: "DIFFERENCE_NOTE_REQUIRED",
      expectedCents: 12000,
      countedCashCents: 11000,
      differenceCents: -1000,
    });
    expect(r.closeOpenShift).not.toHaveBeenCalled();
  });

  it("cierra con diferencia cuando el admin proporciona la nota obligatoria", async () => {
    const withDiff: CashShiftView = {
      ...closedShift,
      countedCashCents: 13000,
      differenceCents: 1000,
      differenceNote: "Sobró un billete de $10",
    };
    const r = repo({ closeOpenShift: vi.fn().mockResolvedValue(withDiff) });
    const result = await createCloseCashShift(
      r,
      clock,
    )({
      adminId: "a1",
      deviceId: "d1",
      countedCashCents: 13000,
      differenceNote: "  Sobró un billete de $10  ",
    });
    expect(result.status).toBe("CLOSED");
    expect(r.closeOpenShift).toHaveBeenCalledWith({
      adminId: "a1",
      deviceId: "d1",
      closedAt: now,
      countedCashCents: 13000,
      differenceNote: "Sobró un billete de $10",
    });
  });

  it("rechaza montos negativos o inválidos", async () => {
    const r = repo();
    await expect(
      createCloseCashShift(
        r,
        clock,
      )({
        adminId: "a1",
        deviceId: "d1",
        countedCashCents: -100,
      }),
    ).rejects.toThrow(DomainError);
  });

  it("sin turno abierto avisa y no inventa un corte", async () => {
    const r = repo({ findOpenShift: vi.fn().mockResolvedValue(null) });
    await expect(
      createCloseCashShift(
        r,
        clock,
      )({
        adminId: "a1",
        deviceId: null,
        countedCashCents: 0,
      }),
    ).rejects.toThrow(DomainError);
  });

  it("muestra el turno abierto y el último cierre del mismo admin", async () => {
    const r = repo({
      findOpenShift: vi.fn().mockResolvedValue(null),
      findLastClosedShift: vi.fn().mockResolvedValue(closedShift),
    });
    const desk = await createGetCashDesk(r)("a1");
    expect(desk.open).toBeNull();
    expect(desk.lastClosed?.id).toBe("shift-1");
    expect(r.findOpenShift).toHaveBeenCalledWith("a1");
  });
});

describe("tablero del día", () => {
  it("consulta el día de México y suma los totales", async () => {
    const reader = {
      readDay: vi.fn().mockResolvedValue([
        { dockId: "c", dockName: "Coatzacoalcos", passengers: 10, revenueCents: 10000, trips: 1 },
        { dockId: "v", dockName: "Villa Allende", passengers: 5, revenueCents: 5000, trips: 1 },
      ]),
    };
    const board = await createGetDayDashboard(reader, clock)();
    expect(board.dateKey).toBe("2026-12-01");
    expect(board.totals).toEqual({ passengers: 15, revenueCents: 15000, trips: 2 });
    expect(reader.readDay).toHaveBeenCalledWith(
      new Date("2026-12-01T06:00:00.000Z"),
      new Date("2026-12-02T06:00:00.000Z"),
    );
  });
});
