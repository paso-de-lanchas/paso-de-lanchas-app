import { describe, expect, it } from "vitest";

import { Money } from "@/domain/shared/money";

import { computeCashCut, mexicoDayRange } from "./cash-cut";

describe("computeCashCut", () => {
  it("suma recargas y boletos en efectivo y resta las devoluciones", () => {
    const cut = computeCashCut({
      cashTopUps: { count: 2, amount: Money.fromPesos("150.00") },
      ticketSales: { count: 3, amount: Money.fromPesos("30.00") },
      cashRefunds: { count: 1, amount: Money.fromPesos("10.00") },
    });
    expect(cut.total.toDecimalString()).toBe("170.00");
    expect(cut.cashTopUps.count).toBe(2);
  });

  it("un turno sin movimientos entrega $0", () => {
    const empty = { count: 0, amount: Money.zero() };
    expect(
      computeCashCut({ cashTopUps: empty, ticketSales: empty, cashRefunds: empty }).total.equals(
        Money.zero(),
      ),
    ).toBe(true);
  });

  it("descuenta devoluciones en efectivo entregadas en el turno aunque la venta fuera de otro turno", () => {
    const cut = computeCashCut({
      cashTopUps: { count: 1, amount: Money.fromPesos("50.00") },
      ticketSales: { count: 0, amount: Money.zero() },
      cashRefunds: { count: 2, amount: Money.fromPesos("20.00") },
    });
    expect(cut.cashRefunds.count).toBe(2);
    expect(cut.total.toDecimalString()).toBe("30.00");
  });
});

describe("mexicoDayRange", () => {
  it("a las 5:00 a. m. de México sigue siendo el mismo día local", () => {
    // 2026-12-01 11:00 UTC = 05:00 en México.
    const range = mexicoDayRange(new Date("2026-12-01T11:00:00.000Z"));
    expect(range.dateKey).toBe("2026-12-01");
    expect(range.from.toISOString()).toBe("2026-12-01T06:00:00.000Z");
    expect(range.toExclusive.toISOString()).toBe("2026-12-02T06:00:00.000Z");
  });

  it("a las 11:00 p. m. de México todavía no cambia de día aunque en UTC ya sea mañana", () => {
    // 2026-12-02 05:00 UTC = 2026-12-01 23:00 en México.
    expect(mexicoDayRange(new Date("2026-12-02T05:00:00.000Z")).dateKey).toBe("2026-12-01");
  });
});
