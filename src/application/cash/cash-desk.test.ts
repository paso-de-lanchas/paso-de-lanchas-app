import { describe, expect, it, vi } from "vitest";

import { computeCashCut } from "@/domain/cash/cash-cut";
import { DomainError } from "@/domain/shared/domain-error";
import { Money } from "@/domain/shared/money";

import { createCloseCashShift, createGetCashDesk, createGetDayDashboard } from "./cash-desk";
import type { CashShiftRepository, CashShiftView } from "./ports";

const now = new Date("2026-12-01T18:00:00.000Z");
const clock = { now: () => now };
const m = (pesos: string, count = 1) => ({ count, amount: Money.fromPesos(pesos) });
const shift: CashShiftView = {
  id: "shift-1",
  dockName: "Coatzacoalcos",
  openedAt: new Date("2026-12-01T14:00:00.000Z"),
  closedAt: now,
  cut: computeCashCut({
    cashTopUps: m("100.00"),
    ticketSales: m("20.00", 2),
    cashRefunds: m("0", 0),
  }),
};

function repo(over: Partial<CashShiftRepository> = {}): CashShiftRepository {
  return {
    findOpenShift: vi.fn().mockResolvedValue(null),
    findLastClosedShift: vi.fn().mockResolvedValue(null),
    closeOpenShift: vi.fn().mockResolvedValue(shift),
    ...over,
  };
}

describe("caja del administrador", () => {
  it("cierra el turno con la hora del reloj y el equipo del admin", async () => {
    const r = repo();
    const closed = await createCloseCashShift(r, clock)({ adminId: "a1", deviceId: "d1" });
    expect(closed.cut.total.toDecimalString()).toBe("120.00");
    // Sin conteo declarado, el cierre no inventa efectivo contado ni nota de diferencia.
    expect(r.closeOpenShift).toHaveBeenCalledWith({
      adminId: "a1",
      deviceId: "d1",
      closedAt: now,
      countedCashCents: null,
      differenceNote: null,
    });
  });

  it("sin turno abierto avisa y no inventa un corte", async () => {
    const r = repo({ closeOpenShift: vi.fn().mockResolvedValue(null) });
    await expect(createCloseCashShift(r, clock)({ adminId: "a1", deviceId: null })).rejects.toThrow(
      DomainError,
    );
  });

  it("muestra el turno abierto y el último cierre del mismo admin", async () => {
    const r = repo({ findLastClosedShift: vi.fn().mockResolvedValue(shift) });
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
