import { describe, expect, it, vi } from "vitest";

import {
  buildDayDetailCsv,
  createGetDayDetail,
  createListAdminIncomeDays,
  type DayDetailRepository,
  parseDayDetailFilters,
} from "./day-detail";

const DOCK_COA = "11111111-1111-4111-8111-111111111111";
const DOCK_VAL = "22222222-2222-4222-8222-222222222222";

function makeRepo(): DayDetailRepository {
  return {
    listDocks: vi.fn().mockResolvedValue([
      { id: DOCK_COA, code: "COA", name: "Coatzacoalcos" },
      { id: DOCK_VAL, code: "VAL", name: "Villa Allende" },
    ]),
    readDayTotals: vi.fn().mockResolvedValue({
      ticketsSold: 2,
      balanceGrossCents: 1000,
      cashGrossCents: 1000,
      balanceRefundsCents: 0,
      cashRefundsCents: 1000,
      pendingCashRefundsCount: 0,
      pendingCashRefundsCents: 0,
      cancelledWithoutRefundCount: 0,
      cancelledWithoutRefundCents: 0,
      cashTopUpCents: 5000,
      onlineTopUpCents: 10000,
    }),
    listDaySales: vi.fn().mockResolvedValue({
      total: 1,
      rows: [
        {
          id: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa",
          createdAt: new Date("2026-12-10T16:00:00.000Z"),
          paymentMethod: "CASH",
          passengerName: '=HYPERLINK("http://evil")',
          registeredByName: "Admin Coa",
          dockId: DOCK_COA,
          dockName: "Coatzacoalcos",
          vesselName: "La Costeña",
          vesselCode: "L-01",
          vesselKind: "BOAT",
          destinationDockName: "Villa Allende",
          boardings: [
            {
              id: "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb",
              ticketCode: "ABC123",
              seatNumber: 1,
              fareCategory: "GENERAL",
              status: "BOARDED",
              amountChargedCents: 1000,
              refundedAmountCents: 0,
              refundMethod: null,
              refundCashShiftId: null,
              cancelledAt: null,
              cancelledByName: null,
              cancelReason: null,
              vehicleLabel: null,
              vehiclePlate: null,
              vehicleTypeName: null,
            },
          ],
        },
      ],
    }),
    listDayTopUps: vi.fn().mockResolvedValue({
      total: 1,
      rows: [
        {
          id: "cccccccc-cccc-4ccc-8ccc-cccccccccccc",
          createdAt: new Date("2026-12-10T15:00:00.000Z"),
          passengerName: "Ana Pérez",
          type: "TOPUP_CASH",
          amountCents: 5000,
          dockName: "Coatzacoalcos",
          performedByName: "Admin Coa",
          reference: "REC-CCCCCC",
        },
      ],
    }),
    listRecentDays: vi.fn().mockResolvedValue([
      {
        dateKey: "2026-12-09",
        ticketsSold: 3,
        balanceGrossCents: 2000,
        cashGrossCents: 1000,
        balanceRefundsCents: 0,
        cashRefundsCents: 0,
        cashTopUpCents: 5000,
        onlineTopUpCents: 0,
      },
      {
        dateKey: "2026-12-10",
        ticketsSold: 2,
        balanceGrossCents: 1000,
        cashGrossCents: 1000,
        balanceRefundsCents: 0,
        cashRefundsCents: 1000,
        cashTopUpCents: 3000,
        onlineTopUpCents: 0,
      },
    ]),
  };
}

describe("parseDayDetailFilters", () => {
  it("ignora filtros inválidos y los reporta en invalid", () => {
    const { filters, invalid } = parseDayDetailFilters({
      vista: "otra",
      muelle: "no-uuid",
      tipo: "AVION",
      pago: "BITCOIN",
      devolucion: "talvez",
      pagina: "-3",
    });

    expect(filters).toEqual({ vista: "boletos", pagina: 1 });
    expect(invalid).toEqual(["vista", "muelle", "tipo", "pago", "devolucion", "pagina"]);
  });
});

describe("createGetDayDetail", () => {
  it("rechaza fechas inválidas", async () => {
    const repo = makeRepo();
    const getDayDetail = createGetDayDetail(repo);

    await expect(
      getDayDetail("2026-02-30", {}, { role: "SUPERADMIN", dockId: null, area: null }),
    ).rejects.toThrow(/calendario/);
  });

  it("RBAC: fuerza muelle y área del ADMIN y excluye recargas en línea", async () => {
    const repo = makeRepo();
    const getDayDetail = createGetDayDetail(repo);

    const detail = await getDayDetail(
      "2026-12-10",
      { muelle: DOCK_VAL, tipo: "FERRY", vista: "recargas" },
      { role: "ADMIN", dockId: DOCK_COA, area: "BOAT" },
    );

    expect(detail.scope.dockId).toBe(DOCK_COA);
    expect(detail.scope.canSelectDock).toBe(false);
    expect(detail.scope.canSelectVesselKind).toBe(false);
    expect(detail.scope.includeOnlineTopUps).toBe(false);
    expect(repo.readDayTotals).toHaveBeenCalledWith(
      expect.objectContaining({
        dockId: DOCK_COA,
        vesselKind: "BOAT",
        includeOnlineTopUps: false,
      }),
    );
    expect(repo.listDayTopUps).toHaveBeenCalledWith(
      expect.objectContaining({
        dockId: DOCK_COA,
        includeOnlineTopUps: false,
      }),
    );
  });

  it("RBAC: rechaza ADMIN sin muelle asignado", async () => {
    const repo = makeRepo();
    const getDayDetail = createGetDayDetail(repo);

    await expect(
      getDayDetail("2026-12-10", {}, { role: "ADMIN", dockId: null, area: null }),
    ).rejects.toThrow(/muelle asignado/);
  });

  it("RBAC: permite a SUPERADMIN consultar ambos muelles (con recargas en línea) o uno específico", async () => {
    const repo = makeRepo();
    const getDayDetail = createGetDayDetail(repo);

    const allDetail = await getDayDetail(
      "2026-12-10",
      {},
      { role: "SUPERADMIN", dockId: null, area: null },
    );
    expect(allDetail.scope.dockId).toBeNull();
    expect(allDetail.scope.canSelectDock).toBe(true);
    expect(allDetail.scope.includeOnlineTopUps).toBe(true);

    const dockDetail = await getDayDetail(
      "2026-12-10",
      { muelle: DOCK_VAL },
      { role: "SUPERADMIN", dockId: null, area: null },
    );
    expect(dockDetail.scope.dockId).toBe(DOCK_VAL);
    expect(dockDetail.scope.includeOnlineTopUps).toBe(false);
  });

  it("genera CSV protegiendo fórmulas con csvCell y una línea por boleto", async () => {
    const repo = makeRepo();
    const getDayDetail = createGetDayDetail(repo);
    const detail = await getDayDetail(
      "2026-12-10",
      {},
      { role: "SUPERADMIN", dockId: null, area: null },
    );

    const csv = buildDayDetailCsv(detail);
    expect(csv).toContain("Código boleto");
    expect(csv).toContain("ABC123");
    // Fórmula neutralizada con comilla simple inicial
    expect(csv).toContain("'=HYPERLINK");
  });
});

describe("createListAdminIncomeDays", () => {
  it("ordena el día más reciente arriba y filtra por muelle/área sin recargas en línea", async () => {
    const repo = makeRepo();
    const listDays = createListAdminIncomeDays(repo, {
      now: () => new Date("2026-12-10T18:00:00.000Z"),
    });

    const result = await listDays({ dockId: DOCK_COA, area: "BOAT" });
    expect(result.days.map((d) => d.dateKey)).toEqual(["2026-12-10", "2026-12-09"]);
    expect(result.totals.grossRevenueCents).toBe(5000);
    expect(result.totals.refundsCents).toBe(1000);
    expect(result.totals.netRevenueCents).toBe(4000);
    expect(result.totals.cashTopUpCents).toBe(8000);
    expect(repo.listRecentDays).toHaveBeenCalledWith(
      expect.objectContaining({
        dockId: DOCK_COA,
        vesselKind: "BOAT",
        includeOnlineTopUps: false,
      }),
    );
  });
});
