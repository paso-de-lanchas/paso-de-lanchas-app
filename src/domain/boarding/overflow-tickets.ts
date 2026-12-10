import { BoardingError, MAX_QR_TICKETS } from "./boarding";

export interface SplitTicketsInput {
  requested: number;
  currentAvailable: number;
  next: { available: number } | null;
}

export interface SplitTicketsResult {
  /** Boletos que van en la lancha que aborda actualmente (incluye siempre al titular). */
  current: number;
  /** Boletos excedentes apartados en la siguiente lancha en fila con llegada confirmada. */
  reserved: number;
}

/**
 * Reparte los boletos pedidos con QR (solo Lancha) entre la lancha actual y la siguiente
 * lancha en fila con llegada confirmada.
 *
 * Reglas:
 * - El titular siempre aborda la lancha actual (requiere al menos 1 lugar libre en ella).
 * - Si los boletos pedidos caben en la actual, `reserved` es 0.
 * - Si no caben todos en la actual, el excedente solo se aparta si existe una siguiente
 *   lancha confirmada y le caben todos los boletos excedentes; si no, lanza `NOT_ENOUGH_SEATS`.
 */
export function splitTicketsAcrossDepartures(input: SplitTicketsInput): SplitTicketsResult {
  const { requested, currentAvailable, next } = input;

  if (!Number.isSafeInteger(requested) || requested < 1 || requested > MAX_QR_TICKETS) {
    throw new BoardingError(
      "INVALID_TICKET_COUNT",
      `Puedes pagar entre 1 y ${MAX_QR_TICKETS} boletos por QR.`,
      { requested, max: MAX_QR_TICKETS },
    );
  }

  if (currentAvailable <= 0) {
    throw new BoardingError("DEPARTURE_FULL", "La embarcación ya está llena.");
  }

  if (requested <= currentAvailable) {
    return { current: requested, reserved: 0 };
  }

  const overflow = requested - currentAvailable;
  const nextAvailable = next ? Math.max(0, next.available) : 0;

  if (next !== null && nextAvailable >= overflow) {
    return { current: currentAvailable, reserved: overflow };
  }

  throw new BoardingError(
    "NOT_ENOUGH_SEATS",
    currentAvailable === 1 ? "Solo queda 1 lugar." : `Solo quedan ${currentAvailable} lugares.`,
    { available: currentAvailable, requested },
  );
}

/**
 * Máximo de boletos seleccionables con QR (1–MAX_QR_TICKETS) considerando los lugares
 * libres de la lancha actual y, si existe, de la siguiente lancha en fila confirmada.
 */
export function maxQrTicketsWithOverflow(input: {
  currentAvailable: number;
  next: { available: number } | null;
}): number {
  const safeCurrent = Math.max(0, input.currentAvailable);
  if (safeCurrent === 0) return 0;
  const safeNext = Math.max(0, input.next?.available ?? 0);
  return Math.min(MAX_QR_TICKETS, safeCurrent + safeNext);
}
