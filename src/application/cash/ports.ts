import type { CashCut } from "@/domain/cash/cash-cut";

export interface CashShiftView {
  id: string;
  dockName: string;
  openedAt: Date;
  closedAt: Date | null;
  cut: CashCut;
}

export interface CashShiftRepository {
  /** Turno abierto del administrador con su corte calculado al momento. */
  findOpenShift(adminId: string): Promise<CashShiftView | null>;
  /** Último turno cerrado del administrador. */
  findLastClosedShift(adminId: string): Promise<CashShiftView | null>;
  /**
   * Cierra el turno abierto del administrador en una transacción: bloquea el turno, calcula el
   * corte con los movimientos de la base, guarda `closed_at` y `cash_total` y escribe la bitácora.
   * Devuelve null si el administrador no tiene turno abierto.
   */
  closeOpenShift(params: {
    adminId: string;
    deviceId: string | null;
    closedAt: Date;
  }): Promise<CashShiftView | null>;
}

export interface DockDayRow {
  dockId: string;
  dockName: string;
  passengers: number;
  revenueCents: number;
  trips: number;
}

export interface DayDashboardReader {
  /** Pasajeros abordados, ingresos de esos abordajes y viajes iniciados, por muelle de origen. */
  readDay(from: Date, toExclusive: Date): Promise<DockDayRow[]>;
}
