import { describe, expect, it } from "vitest";

import {
  boardingStatusLabel,
  computeDayTotals,
  computeSaleFinancials,
  fareCategoryLabel,
  formatFullMexicoDate,
  formatLongDayMonth,
  formatMexicoDateKey,
  paymentMethodLabel,
  refundMethodLabel,
  resolveMexicoRecentDaysRange,
  resolveMexicoSingleDayRange,
  summarizeCategories,
  topUpTypeLabel,
  vesselKindLabel,
} from "./day-detail";

describe("resolveMexicoSingleDayRange y fechas en hora de México", () => {
  it("resuelve un día válido en hora de México (UTC-6)", () => {
    const range = resolveMexicoSingleDayRange("2026-12-10");
    expect(range.dateKey).toBe("2026-12-10");
    expect(range.from.toISOString()).toBe("2026-12-10T06:00:00.000Z");
    expect(range.toExclusive.toISOString()).toBe("2026-12-11T06:00:00.000Z");
  });

  it("rechaza formatos inválidos y fechas inexistentes en el calendario", () => {
    expect(() => resolveMexicoSingleDayRange("10-12-2026")).toThrow(/AAAA-MM-DD/);
    expect(() => resolveMexicoSingleDayRange("2026-02-30")).toThrow(/calendario/);
    expect(() => resolveMexicoSingleDayRange("no-es-fecha")).toThrow(/AAAA-MM-DD/);
  });

  it("convierte instantes a fecha de México y formatea etiquetas legibles", () => {
    // 2026-12-11 02:30 UTC es todavía 2026-12-10 20:30 en México (UTC-6)
    expect(formatMexicoDateKey(new Date("2026-12-11T02:30:00.000Z"))).toBe("2026-12-10");
    expect(formatMexicoDateKey(new Date("2026-12-11T06:00:00.000Z"))).toBe("2026-12-11");
    expect(formatLongDayMonth("2026-12-10")).toBe("10 de diciembre");
    expect(formatFullMexicoDate("2026-12-10")).toContain("10 de diciembre de 2026");
  });

  it("resuelve el rango de los últimos 31 días incluyendo hoy", () => {
    const range = resolveMexicoRecentDaysRange(new Date("2026-12-10T18:00:00.000Z"), 31);
    expect(range.fromDateKey).toBe("2026-11-10");
    expect(range.toDateKey).toBe("2026-12-10");
    expect(range.from.toISOString()).toBe("2026-11-10T06:00:00.000Z");
    expect(range.toExclusive.toISOString()).toBe("2026-12-11T06:00:00.000Z");
  });
});

describe("etiquetas de métodos, estados y categorías", () => {
  it("devuelve etiquetas exactas para pago, devolución, estado, tipo y recargas", () => {
    expect(paymentMethodLabel("BALANCE")).toBe("Saldo con QR");
    expect(paymentMethodLabel("CASH")).toBe("Efectivo");

    expect(refundMethodLabel("BALANCE", null)).toBe("Saldo");
    expect(refundMethodLabel("CASH", "shift-1")).toBe("Efectivo");
    expect(refundMethodLabel("CASH", null)).toBe("Efectivo pendiente de entregar");
    expect(refundMethodLabel("NONE", null)).toBe("Sin devolución");
    expect(refundMethodLabel(null, null)).toBe("—");

    expect(boardingStatusLabel("BOARDED")).toBe("Abordó");
    expect(boardingStatusLabel("CANCELLED")).toBe("Cancelado");
    expect(boardingStatusLabel("REASSIGNED")).toBe("Reasignado");

    expect(fareCategoryLabel("STUDENT")).toBe("Estudiante");
    expect(vesselKindLabel("BOAT")).toBe("Lancha");
    expect(vesselKindLabel("FERRY")).toBe("Transbordador");
    expect(topUpTypeLabel("TOPUP_CASH")).toBe("Efectivo en taquilla");
    expect(topUpTypeLabel("TOPUP_ONLINE")).toBe("En línea");
  });

  it("resume categorías de boletos en orden consistente", () => {
    expect(summarizeCategories(["STUDENT", "GENERAL", "STUDENT"])).toBe("1 General · 2 Estudiante");
    expect(summarizeCategories([])).toBe("—");
  });
});

describe("computeSaleFinancials y computeDayTotals", () => {
  it("calcula cobrado, devuelto y neto por compra excluyendo REASSIGNED", () => {
    const summary = computeSaleFinancials(
      [
        {
          status: "BOARDED",
          amountChargedCents: 1000,
          refundMethod: null,
          refundedAmountCents: 0,
          refundCashShiftId: null,
          cancelledAt: null,
        },
        {
          status: "CANCELLED",
          amountChargedCents: 1000,
          refundMethod: "CASH",
          refundedAmountCents: 1000,
          refundCashShiftId: "shift-1",
          cancelledAt: new Date("2026-12-10T15:00:00.000Z"),
        },
        {
          status: "CANCELLED",
          amountChargedCents: 1000,
          refundMethod: "NONE",
          refundedAmountCents: 0,
          refundCashShiftId: null,
          cancelledAt: new Date("2026-12-10T16:00:00.000Z"),
        },
        {
          status: "REASSIGNED",
          amountChargedCents: 1000,
          refundMethod: null,
          refundedAmountCents: 0,
          refundCashShiftId: null,
          cancelledAt: null,
        },
      ],
      "2026-12-10",
    );

    expect(summary.chargedCents).toBe(3000);
    expect(summary.refundedCents).toBe(1000);
    expect(summary.netCents).toBe(2000);
    expect(summary.hasAnyCancellation).toBe(true);
    expect(summary.hasRefund).toBe(true);
    expect(summary.refundedOnAnotherDay).toBe(false);
    expect(summary.refundMethodSummary).toBe("Efectivo / Sin devolución");
  });

  it("detecta cuando una compra del día se devolvió en otro día (hora de México)", () => {
    const summary = computeSaleFinancials(
      [
        {
          status: "CANCELLED",
          amountChargedCents: 1000,
          refundMethod: "BALANCE",
          refundedAmountCents: 1000,
          refundCashShiftId: null,
          // 2026-12-11 18:00 UTC = 2026-12-11 12:00 México (otro día)
          cancelledAt: new Date("2026-12-11T18:00:00.000Z"),
        },
      ],
      "2026-12-10",
    );

    expect(summary.chargedCents).toBe(1000);
    expect(summary.refundedCents).toBe(1000);
    expect(summary.netCents).toBe(0);
    expect(summary.refundedOnAnotherDay).toBe(true);
    expect(summary.refundMethodSummary).toBe("Saldo");
  });

  it("cuadra totales del día: bruto − devoluciones = neto y suma recargas", () => {
    const totals = computeDayTotals({
      ticketsSold: 5,
      balanceGrossCents: 3000,
      cashGrossCents: 2000,
      balanceRefundsCents: 1000,
      cashRefundsCents: 500,
      pendingCashRefundsCount: 0,
      pendingCashRefundsCents: 0,
      cancelledWithoutRefundCount: 1,
      cancelledWithoutRefundCents: 1000,
      cashTopUpCents: 15000,
      onlineTopUpCents: 10000,
    });

    expect(totals.grossRevenueCents).toBe(5000);
    expect(totals.refundsCents).toBe(1500);
    expect(totals.netRevenueCents).toBe(3500);
    expect(totals.grossRevenueCents - totals.refundsCents).toBe(totals.netRevenueCents);
    expect(totals.balanceNetCents).toBe(2000);
    expect(totals.cashNetCents).toBe(1500);
    expect(totals.totalTopUpCents).toBe(25000);
  });
});
