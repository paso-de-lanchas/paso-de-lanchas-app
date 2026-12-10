import type { CashCut } from "@/domain/cash/cash-cut";

export interface CashShiftMovementItem {
  id: string;
  kind: "TOPUP_CASH" | "TICKET_SALE" | "CASH_REFUND";
  passengerLabel: string;
  folio: string;
  amountCents: number;
  createdAt: Date;
}

export interface CashShiftView {
  id: string;
  dockName: string;
  deviceName?: string | null;
  openedAt: Date;
  closedAt: Date | null;
  cut: CashCut;
  /** Cobros con saldo (QR) en el turno del admin (informativo, no es efectivo). */
  balanceSales?: { count: number; amountCents: number };
  /** Efectivo contado declarado por el admin al cerrar el turno (centavos). */
  countedCashCents?: number | null;
  /** Diferencia = contado - esperado (centavos). Negativo = faltante, positivo = sobrante. */
  differenceCents?: number | null;
  differenceNote?: string | null;
  /** Movimientos recientes en efectivo del turno. */
  recentMovements?: CashShiftMovementItem[];
}

export interface CashShiftRepository {
  /** Turno abierto del administrador con su corte calculado al momento. */
  findOpenShift(adminId: string): Promise<CashShiftView | null>;
  /** Último turno cerrado del administrador. */
  findLastClosedShift(adminId: string): Promise<CashShiftView | null>;
  /**
   * Cierra el turno abierto del administrador en una transacción: bloquea el turno, calcula el
   * corte con los movimientos de la base, guarda `closed_at`, `cash_total`, `counted_cash` y
   * `difference_note`, y escribe la bitácora.
   * Devuelve null si el administrador no tiene turno abierto.
   */
  closeOpenShift(params: {
    adminId: string;
    deviceId: string | null;
    closedAt: Date;
    countedCashCents?: number | null;
    differenceNote?: string | null;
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
