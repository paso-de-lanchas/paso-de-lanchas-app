import { describe, expect, it } from "vitest";

import {
  computeAverageOccupancyPercent,
  computeDeltaPercent,
  computePeakHours,
  computeReportRevenueBreakdown,
  formatHourRange,
  resolveMexicoDateRange,
} from "./report-metrics";

describe("resolveMexicoDateRange", () => {
  // 2026-12-03 18:00:00 UTC = 2026-12-03 12:00:00 hora de México (UTC-6)
  const now = new Date("2026-12-03T18:00:00.000Z");

  it("resuelve 'today' en hora de México y su periodo anterior (ayer)", () => {
    const range = resolveMexicoDateRange({ preset: "today", now });
    expect(range.fromDateKey).toBe("2026-12-03");
    expect(range.toDateKey).toBe("2026-12-03");
    expect(range.daysCount).toBe(1);
    expect(range.from.toISOString()).toBe("2026-12-03T06:00:00.000Z");
    expect(range.toExclusive.toISOString()).toBe("2026-12-04T06:00:00.000Z");
    expect(range.prevFrom.toISOString()).toBe("2026-12-02T06:00:00.000Z");
    expect(range.prevToExclusive.toISOString()).toBe("2026-12-03T06:00:00.000Z");
  });

  it("resuelve '7d' como los últimos 7 días incluyendo hoy", () => {
    const range = resolveMexicoDateRange({ preset: "7d", now });
    expect(range.fromDateKey).toBe("2026-11-27");
    expect(range.toDateKey).toBe("2026-12-03");
    expect(range.daysCount).toBe(7);
    expect(range.prevFrom.toISOString()).toBe("2026-11-20T06:00:00.000Z");
  });

  it("resuelve 'month' desde el día 1 del mes en hora de México", () => {
    const range = resolveMexicoDateRange({ preset: "month", now });
    expect(range.fromDateKey).toBe("2026-12-01");
    expect(range.toDateKey).toBe("2026-12-03");
    expect(range.daysCount).toBe(3);
  });

  it("resuelve 'custom' y rechaza rangos invertidos o demasiado largos", () => {
    const range = resolveMexicoDateRange({
      preset: "custom",
      from: "2026-11-10",
      to: "2026-11-15",
      now,
    });
    expect(range.daysCount).toBe(6);
    expect(range.label).toBe("2026-11-10 a 2026-11-15");

    expect(() =>
      resolveMexicoDateRange({ preset: "custom", from: "2026-11-20", to: "2026-11-10", now }),
    ).toThrow(/posterior/);

    expect(() =>
      resolveMexicoDateRange({ preset: "custom", from: "2025-01-01", to: "2026-12-01", now }),
    ).toThrow(/366/);

    expect(() => resolveMexicoDateRange({ preset: "custom", now })).toThrow(/inicio y de fin/);
  });
});

describe("métricas de reportes", () => {
  it("calcula variación porcentual respecto al periodo anterior", () => {
    expect(computeDeltaPercent(120, 100)).toBe(20);
    expect(computeDeltaPercent(75, 100)).toBe(-25);
    expect(computeDeltaPercent(0, 0)).toBeNull();
    expect(computeDeltaPercent(15, 0)).toBe(100);
  });

  it("calcula ocupación promedio segura entre 0 y 100", () => {
    expect(computeAverageOccupancyPercent(0, 0)).toBe(0);
    expect(computeAverageOccupancyPercent(30, 40)).toBe(75);
    expect(computeAverageOccupancyPercent(45, 40)).toBe(100);
  });

  it("ordena horas pico descendentemente y excluye horas sin pasajeros", () => {
    const peaks = computePeakHours(
      [
        { hour: 6, label: formatHourRange(6), passengers: 0, trips: 0 },
        { hour: 7, label: formatHourRange(7), passengers: 180, trips: 5 },
        { hour: 8, label: formatHourRange(8), passengers: 210, trips: 6 },
        { hour: 18, label: formatHourRange(18), passengers: 95, trips: 3 },
      ],
      2,
    );
    expect(peaks).toHaveLength(2);
    expect(peaks[0].hour).toBe(8);
    expect(peaks[0].label).toBe("08:00 – 09:00");
    expect(peaks[1].hour).toBe(7);
  });

  it("calcula ingreso bruto, devoluciones y neto por método de pago", () => {
    expect(
      computeReportRevenueBreakdown({
        balanceGrossCents: 10000,
        cashGrossCents: 5000,
        balanceRefundsCents: 1500,
        cashRefundsCents: 1000,
      }),
    ).toEqual({
      grossRevenueCents: 15000,
      refundsCents: 2500,
      netRevenueCents: 12500,
      balanceNetCents: 8500,
      cashNetCents: 4000,
    });
  });

  it("permite ingreso neto negativo en un día con devoluciones mayores a las ventas", () => {
    expect(
      computeReportRevenueBreakdown({
        balanceGrossCents: 0,
        cashGrossCents: 0,
        balanceRefundsCents: 0,
        cashRefundsCents: 2000,
      }),
    ).toEqual({
      grossRevenueCents: 0,
      refundsCents: 2000,
      netRevenueCents: -2000,
      balanceNetCents: 0,
      cashNetCents: -2000,
    });
  });
});
