import { z } from "zod";

import { parseInput } from "@/application/shared/input-error";
import { type Clock, systemClock } from "@/application/shared/ports";
import {
  computeAverageOccupancyPercent,
  computeDeltaPercent,
  computePeakHours,
  computeReportRevenueBreakdown,
  resolveMexicoDateRange,
} from "@/domain/reports/report-metrics";
import { DomainError } from "@/domain/shared/domain-error";

import type { GeneratedReport, ReportRepository } from "./ports";

const dateKeySchema = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Fecha inválida (usa AAAA-MM-DD).");

export const reportFilterSchema = z.object({
  preset: z.enum(["today", "7d", "month", "custom"]).default("7d"),
  from: dateKeySchema.optional(),
  to: dateKeySchema.optional(),
  dockId: z.string().uuid().or(z.literal("ALL")).optional(),
});

export interface ReportActor {
  role: "ADMIN" | "SUPERADMIN";
  dockId: string | null;
}

/**
 * Genera el reporte operativo y financiero (issue #75, RF-110 a RF-115).
 * Regla RBAC: un ADMIN solo consulta su propio muelle; un SUPERADMIN puede consultar ambos o uno.
 */
export function createGenerateReport(repo: ReportRepository, clock: Clock = systemClock) {
  return async function generateReport(
    rawInput: unknown,
    actor: ReportActor,
  ): Promise<GeneratedReport> {
    const parsed = parseInput(reportFilterSchema, rawInput);
    const range = resolveMexicoDateRange({
      preset: parsed.preset,
      from: parsed.from,
      to: parsed.to,
      now: clock.now(),
    });

    const docks = await repo.listDocks();
    let effectiveDockId: string | null;

    if (actor.role === "ADMIN") {
      if (!actor.dockId) {
        throw new DomainError(
          "DOCK_REQUIRED",
          "Tu cuenta de administrador no tiene un muelle asignado.",
        );
      }
      effectiveDockId = actor.dockId;
    } else {
      effectiveDockId =
        parsed.dockId && parsed.dockId !== "ALL" && docks.some((d) => d.id === parsed.dockId)
          ? parsed.dockId
          : null;
    }

    const [snapshot, prevTotals] = await Promise.all([
      repo.readSnapshot(range.from, range.toExclusive, effectiveDockId),
      repo.readTotals(range.prevFrom, range.prevToExclusive, effectiveDockId),
    ]);

    const currentRev = computeReportRevenueBreakdown({
      balanceGrossCents: snapshot.totals.balanceGrossRevenueCents,
      cashGrossCents: snapshot.totals.cashTicketGrossRevenueCents,
      balanceRefundsCents: snapshot.totals.balanceRefundsCents,
      cashRefundsCents: snapshot.totals.cashRefundsCents,
    });
    const prevRev = computeReportRevenueBreakdown({
      balanceGrossCents: prevTotals.balanceGrossRevenueCents,
      cashGrossCents: prevTotals.cashTicketGrossRevenueCents,
      balanceRefundsCents: prevTotals.balanceRefundsCents,
      cashRefundsCents: prevTotals.cashRefundsCents,
    });

    const dockName = effectiveDockId
      ? (docks.find((d) => d.id === effectiveDockId)?.name ?? "Muelle asignado")
      : "Ambos muelles";

    return {
      range: {
        preset: range.preset,
        fromDateKey: range.fromDateKey,
        toDateKey: range.toDateKey,
        daysCount: range.daysCount,
        label: range.label,
      },
      scope: {
        dockId: effectiveDockId,
        dockName,
        canSelectDock: actor.role === "SUPERADMIN",
        docks,
      },
      kpis: {
        passengers: snapshot.totals.passengers,
        passengersDeltaPct: computeDeltaPercent(snapshot.totals.passengers, prevTotals.passengers),
        vehicles: snapshot.totals.vehicles,
        vehiclesDeltaPct: computeDeltaPercent(snapshot.totals.vehicles, prevTotals.vehicles),
        grossRevenueCents: currentRev.grossRevenueCents,
        revenueCents: currentRev.netRevenueCents,
        revenueDeltaPct: computeDeltaPercent(currentRev.netRevenueCents, prevRev.netRevenueCents),
        balanceGrossRevenueCents: snapshot.totals.balanceGrossRevenueCents,
        cashTicketGrossRevenueCents: snapshot.totals.cashTicketGrossRevenueCents,
        balanceRevenueCents: currentRev.balanceNetCents,
        cashTicketRevenueCents: currentRev.cashNetCents,
        onlineTopUpCents: snapshot.totals.onlineTopUpCents,
        cashTopUpCents: snapshot.totals.cashTopUpCents,
        refundsCents: currentRev.refundsCents,
        balanceRefundsCents: snapshot.totals.balanceRefundsCents,
        cashRefundsCents: snapshot.totals.cashRefundsCents,
        pendingCashRefundsCount: snapshot.totals.pendingCashRefundsCount,
        pendingCashRefundsCents: snapshot.totals.pendingCashRefundsCents,
        cancelledWithoutRefundCount: snapshot.totals.cancelledWithoutRefundCount,
        cancelledWithoutRefundCents: snapshot.totals.cancelledWithoutRefundCents,
        tripsCompleted: snapshot.totals.tripsCompleted,
        tripsDeltaPct: computeDeltaPercent(
          snapshot.totals.tripsCompleted,
          prevTotals.tripsCompleted,
        ),
        tripsCancelled: snapshot.totals.tripsCancelled,
        avgOccupancyPct: computeAverageOccupancyPercent(
          snapshot.totals.totalOccupiedSeats,
          snapshot.totals.totalSeatCapacity,
        ),
        avgCrossingMinutes: snapshot.totals.avgCrossingMinutes,
      },
      byCategory: snapshot.byCategory,
      byVehicleType: snapshot.byVehicleType,
      byDay: snapshot.byDay,
      byHour: snapshot.byHour,
      peakHours: computePeakHours(snapshot.byHour, 5),
      byDock: snapshot.byDock,
    };
  };
}
