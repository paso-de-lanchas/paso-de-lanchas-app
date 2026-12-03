import { type Clock, systemClock } from "@/application/shared/ports";
import { mexicoDayRange } from "@/domain/cash/cash-cut";
import { DomainError } from "@/domain/shared/domain-error";

import type { CashShiftRepository, CashShiftView, DayDashboardReader, DockDayRow } from "./ports";

/** Lo que ve el administrador en /admin/caja: su turno abierto o el último cierre. */
export function createGetCashDesk(repo: CashShiftRepository) {
  return async function getCashDesk(
    adminId: string,
  ): Promise<{ open: CashShiftView | null; lastClosed: CashShiftView | null }> {
    const [open, lastClosed] = await Promise.all([
      repo.findOpenShift(adminId),
      repo.findLastClosedShift(adminId),
    ]);
    return { open, lastClosed };
  };
}

/** Cierra el turno de caja del administrador (RF-113). Solo el dueño del turno lo cierra. */
export function createCloseCashShift(repo: CashShiftRepository, clock: Clock = systemClock) {
  return async function closeCashShift(input: {
    adminId: string;
    deviceId: string | null;
    countedCashCents?: number | null;
    differenceNote?: string | null;
  }): Promise<CashShiftView> {
    if (
      input.countedCashCents !== undefined &&
      input.countedCashCents !== null &&
      (!Number.isSafeInteger(input.countedCashCents) || input.countedCashCents < 0)
    ) {
      throw new DomainError(
        "INVALID_COUNTED_CASH",
        "El efectivo contado debe ser un monto igual o mayor a $0.00.",
      );
    }

    const note = input.differenceNote?.trim() || null;

    const closed = await repo.closeOpenShift({
      adminId: input.adminId,
      deviceId: input.deviceId,
      closedAt: clock.now(),
      countedCashCents: input.countedCashCents ?? null,
      differenceNote: note,
    });
    if (!closed) {
      throw new DomainError("NO_OPEN_CASH_SHIFT", "No tienes un turno de caja abierto.");
    }
    return closed;
  };
}

/** Tablero del día (RF-115, versión mínima): por muelle, en hora de México. */
export function createGetDayDashboard(reader: DayDashboardReader, clock: Clock = systemClock) {
  return async function getDayDashboard(): Promise<{
    dateKey: string;
    rows: DockDayRow[];
    totals: { passengers: number; revenueCents: number; trips: number };
  }> {
    const { from, toExclusive, dateKey } = mexicoDayRange(clock.now());
    const rows = await reader.readDay(from, toExclusive);
    const totals = rows.reduce(
      (acc, r) => ({
        passengers: acc.passengers + r.passengers,
        revenueCents: acc.revenueCents + r.revenueCents,
        trips: acc.trips + r.trips,
      }),
      { passengers: 0, revenueCents: 0, trips: 0 },
    );
    return { dateKey, rows, totals };
  };
}
