import { describe, expect, it, vi } from "vitest";

import { createGenerateReport } from "./generate-report";
import type { ReportPeriodTotals, ReportRepository, ReportSnapshot } from "./ports";

const DOCK_COA = "11111111-1111-4111-8111-111111111111";
const DOCK_VAL = "22222222-2222-4222-8222-222222222222";

function makeTotals(overrides: Partial<ReportPeriodTotals> = {}): ReportPeriodTotals {
  return {
    passengers: 120,
    vehicles: 10,
    balanceRevenueCents: 60000,
    cashTicketRevenueCents: 24000,
    onlineTopUpCents: 30000,
    cashTopUpCents: 45000,
    refundsCents: 1400,
    tripsCompleted: 4,
    tripsCancelled: 1,
    totalOccupiedSeats: 120,
    totalSeatCapacity: 160,
    avgCrossingMinutes: 11,
    ...overrides,
  };
}

function makeSnapshot(): ReportSnapshot {
  return {
    totals: makeTotals(),
    byCategory: [
      { category: "GENERAL", label: "General", count: 100, revenueCents: 70000 },
      { category: "STUDENT", label: "Estudiante", count: 20, revenueCents: 10000 },
    ],
    byVehicleType: [{ vehicleTypeName: "Automóvil", count: 10, revenueCents: 15000 }],
    byDay: [
      {
        dateKey: "2026-12-03",
        label: "jue, 3 dic",
        passengers: 120,
        balanceCents: 60000,
        cashCents: 24000,
        onlineTopUpCents: 30000,
        totalRevenueCents: 84000,
        trips: 4,
        cancelledTrips: 1,
        avgOccupancyPct: 75,
      },
    ],
    byHour: [
      { hour: 7, label: "07:00 – 08:00", passengers: 80, trips: 2 },
      { hour: 8, label: "08:00 – 09:00", passengers: 40, trips: 2 },
    ],
    byDock: [
      {
        dockId: DOCK_COA,
        dockName: "Coatzacoalcos",
        passengers: 120,
        trips: 4,
        revenueCents: 84000,
      },
    ],
  };
}

function makeRepo(
  prevTotals = makeTotals({
    passengers: 100,
    balanceRevenueCents: 50000,
    cashTicketRevenueCents: 20000,
    tripsCompleted: 4,
  }),
): ReportRepository {
  return {
    listDocks: vi.fn().mockResolvedValue([
      { id: DOCK_COA, code: "COA", name: "Coatzacoalcos" },
      { id: DOCK_VAL, code: "VAL", name: "Villa Allende" },
    ]),
    readSnapshot: vi.fn().mockResolvedValue(makeSnapshot()),
    readTotals: vi.fn().mockResolvedValue(prevTotals),
  };
}

describe("createGenerateReport", () => {
  const fixedClock = { now: () => new Date("2026-12-03T18:00:00.000Z") };

  it("fuerza el muelle del ADMIN aunque solicite otro muelle o ALL", async () => {
    const repo = makeRepo();
    const generateReport = createGenerateReport(repo, fixedClock);

    const report = await generateReport(
      { preset: "7d", dockId: DOCK_VAL },
      { role: "ADMIN", dockId: DOCK_COA },
    );

    expect(repo.readSnapshot).toHaveBeenCalledWith(expect.any(Date), expect.any(Date), DOCK_COA);
    expect(report.scope.dockId).toBe(DOCK_COA);
    expect(report.scope.dockName).toBe("Coatzacoalcos");
    expect(report.scope.canSelectDock).toBe(false);
    expect(report.kpis.passengers).toBe(120);
    expect(report.kpis.passengersDeltaPct).toBe(20);
    expect(report.kpis.revenueCents).toBe(84000);
    expect(report.kpis.revenueDeltaPct).toBe(20);
    expect(report.kpis.avgOccupancyPct).toBe(75);
    expect(report.peakHours[0]?.hour).toBe(7);
  });

  it("rechaza ADMIN sin muelle asignado", async () => {
    const repo = makeRepo();
    const generateReport = createGenerateReport(repo, fixedClock);

    await expect(
      generateReport({ preset: "today" }, { role: "ADMIN", dockId: null }),
    ).rejects.toThrow(/muelle asignado/);
  });

  it("permite a SUPERADMIN consultar ambos muelles o elegir uno", async () => {
    const repo = makeRepo();
    const generateReport = createGenerateReport(repo, fixedClock);

    const allReport = await generateReport(
      { preset: "today", dockId: "ALL" },
      { role: "SUPERADMIN", dockId: null },
    );
    expect(allReport.scope.dockId).toBeNull();
    expect(allReport.scope.dockName).toBe("Ambos muelles");
    expect(allReport.scope.canSelectDock).toBe(true);

    const valReport = await generateReport(
      { preset: "month", dockId: DOCK_VAL },
      { role: "SUPERADMIN", dockId: null },
    );
    expect(valReport.scope.dockId).toBe(DOCK_VAL);
    expect(valReport.scope.dockName).toBe("Villa Allende");
  });
});
