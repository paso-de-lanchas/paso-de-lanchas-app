/**
 * Corte de caja del turno (RF-113): cuánto efectivo debe entregar el administrador.
 * Entra: recargas en efectivo y boletos vendidos en efectivo en la taquilla durante el turno.
 * Sale: devoluciones en efectivo entregadas desde este turno (`refund_cash_shift_id`).
 */
import { Money } from "@/domain/shared/money";

export interface CashCutMovements {
  cashTopUps: { count: number; amount: Money };
  ticketSales: { count: number; amount: Money };
  cashRefunds: { count: number; amount: Money };
}

export interface CashCut extends CashCutMovements {
  total: Money;
}

export function computeCashCut(movements: CashCutMovements): CashCut {
  const total = movements.cashTopUps.amount
    .add(movements.ticketSales.amount)
    .subtract(movements.cashRefunds.amount);
  return { ...movements, total };
}

/** México (hora del centro) no tiene horario de verano desde 2022: siempre UTC-6. */
const MEXICO_OFFSET_MS = 6 * 60 * 60 * 1000;
const DAY_MS = 24 * 60 * 60 * 1000;

/** El día de hoy en hora de México, como rango UTC [desde, hasta). */
export function mexicoDayRange(now: Date): { from: Date; toExclusive: Date; dateKey: string } {
  const local = new Date(now.getTime() - MEXICO_OFFSET_MS);
  const startLocal = Date.UTC(local.getUTCFullYear(), local.getUTCMonth(), local.getUTCDate());
  const from = new Date(startLocal + MEXICO_OFFSET_MS);
  return {
    from,
    toExclusive: new Date(from.getTime() + DAY_MS),
    dateKey: new Date(startLocal).toISOString().slice(0, 10),
  };
}
