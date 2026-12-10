import { isVehicleSpace, vehicleSpaceLabel } from "@/domain/fleet/vehicle-space";
import { DomainError } from "@/domain/shared/domain-error";
import type { Money } from "@/domain/shared/money";

/**
 * Reglas del abordaje con QR (RF-043 a RF-052). Son funciones puras: el caso de uso las
 * aplica DENTRO de la transacción, con la salida ya bloqueada (`SELECT … FOR UPDATE`).
 */

/** Error de abordaje con datos extra para la pantalla (p. ej. cuánto falta de saldo). */
export class BoardingError extends DomainError {
  constructor(
    code: BoardingErrorCode,
    message: string,
    readonly details: Record<string, unknown> = {},
  ) {
    super(code, message);
    this.name = "BoardingError";
  }
}

export const MAX_QR_TICKETS = 5;

export type QrBoardingRejectReason =
  "MALFORMED" | "TAMPERED" | "EXPIRED" | "REVOKED" | "ALREADY_USED";

export const QR_REJECT_MESSAGES: Record<QrBoardingRejectReason, string> = {
  EXPIRED: "El código QR ya venció. Pide al pasajero que muestre el código nuevo en su pantalla.",
  TAMPERED: "El código QR no es válido o fue alterado.",
  MALFORMED: "Esto no es un código QR de Paso de Lanchas.",
  REVOKED:
    "Este QR pertenece a una sesión cerrada. El pasajero debe abrir la app con internet para renovarlo.",
  ALREADY_USED:
    "Este código QR ya se usó. Pide al pasajero que espere el siguiente código (cambia cada 30 s).",
};

/** Siempre empieza con «QR no válido.» (el texto de siempre) y luego el motivo concreto. */
export function qrRejectMessage(reason: QrBoardingRejectReason): string {
  return `QR no válido. ${QR_REJECT_MESSAGES[reason]}`;
}

export type BoardingErrorCode =
  | "NO_DOCK_ASSIGNED"
  | "AUTHORIZED_DEVICE_REQUIRED"
  | "QR_REJECTED"
  | "QR_ALREADY_USED"
  | "PASSENGER_NOT_ACTIVE"
  | "NO_DEPARTURE_BOARDING"
  | "DEPARTURE_FULL"
  | "NOT_ENOUGH_SEATS"
  | "INVALID_TICKET_COUNT"
  | "TICKET_LIMIT_REACHED"
  | "ALREADY_BOARDED"
  | "VEHICLE_NOT_ALLOWED"
  | "VEHICLE_NOT_ALLOWED_ON_BOAT"
  | "VEHICLE_NOT_FOUND"
  | "VEHICLE_CHOICE_REQUIRED"
  | "VEHICLE_ALREADY_BOARDED"
  | "VEHICLE_SPACE_FULL"
  | "PHYSICAL_CREDENTIAL_NOT_ALLOWED"
  | "INSUFFICIENT_BALANCE"
  | "BOARDING_NOT_FOUND"
  | "BOARDING_NOT_CANCELLABLE";

export interface BoardingDepartureState {
  status: string;
  passengerCapacity: number;
  occupiedSeats: number;
}

/**
 * La salida debe estar abordando y tener cupo suficiente para `count` boletos (cero sobreventa,
 * RF-046). Si no queda ningún lugar lanza `DEPARTURE_FULL`; si quedan lugares pero menos que
 * `count`, lanza `NOT_ENOUGH_SEATS`.
 */
export function assertSeatsAvailable(departure: BoardingDepartureState, count = 1): void {
  if (!Number.isSafeInteger(count) || count < 1 || count > MAX_QR_TICKETS) {
    throw new BoardingError(
      "INVALID_TICKET_COUNT",
      `Puedes pagar entre 1 y ${MAX_QR_TICKETS} boletos por QR.`,
      { requested: count, max: MAX_QR_TICKETS },
    );
  }
  if (departure.status !== "BOARDING") {
    throw new BoardingError(
      "NO_DEPARTURE_BOARDING",
      "No hay ninguna embarcación abordando en este muelle.",
    );
  }
  const available = departure.passengerCapacity - departure.occupiedSeats;
  if (available <= 0) {
    throw new BoardingError("DEPARTURE_FULL", "La embarcación ya está llena.", {
      capacity: departure.passengerCapacity,
    });
  }
  if (count > available) {
    throw new BoardingError(
      "NOT_ENOUGH_SEATS",
      available === 1 ? "Solo queda 1 lugar." : `Solo quedan ${available} lugares.`,
      { available, requested: count },
    );
  }
}

/** Alias retrocompatible para verificar al menos `count` lugares disponibles. */
export function assertSeatAvailable(departure: BoardingDepartureState, count = 1): void {
  assertSeatsAvailable(departure, count);
}

/** Con este abordaje, ¿la salida queda llena? Entonces se cierra y pasa la siguiente. */
export function isFullAfterBoarding(departure: BoardingDepartureState, count = 1): boolean {
  return departure.occupiedSeats + count >= departure.passengerCapacity;
}

/** Formatea una lista de lugares en español: [12] → "12", [12, 13] → "12 y 13", [12, 13, 14] → "12, 13 y 14". */
export function formatSeatList(seats: readonly number[]): string {
  if (seats.length === 0) return "";
  if (seats.length === 1) return String(seats[0]);
  if (seats.length === 2) return `${seats[0]} y ${seats[1]}`;
  return `${seats.slice(0, -1).join(", ")} y ${seats[seats.length - 1]}`;
}

/** Formatea un rango o lista corta de lugares para el motivo del movimiento: [12, 13, 14] → "12–14". */
export function formatSeatRange(seats: readonly number[]): string {
  if (seats.length === 0) return "";
  if (seats.length === 1) return String(seats[0]);
  const sorted = [...seats].sort((a, b) => a - b);
  const consecutive = sorted.every((s, idx) => idx === 0 || s === sorted[idx - 1] + 1);
  if (consecutive) return `${sorted[0]}–${sorted[sorted.length - 1]}`;
  return formatSeatList(sorted);
}

/**
 * Devuelve los `count` números de lugar libres más bajos (empezando en 1) que no estén en
 * `takenSeats`. Los lugares pueden no ser consecutivos si se canceló un abordaje anterior.
 * Si se indica `capacity`, nunca supera ese límite.
 */
export function lowestFreeSeats(
  takenSeats: readonly number[],
  count: number,
  capacity?: number,
): number[] {
  if (!Number.isSafeInteger(count) || count < 1) {
    throw new DomainError("INVALID_SEAT_COUNT", "La cantidad de lugares solicitados no es válida.");
  }
  if (capacity !== undefined && (!Number.isSafeInteger(capacity) || capacity < 1)) {
    throw new DomainError("INVALID_CAPACITY", "La capacidad de la embarcación no es válida.");
  }
  const taken = new Set<number>();
  for (const seat of takenSeats) {
    if (!Number.isSafeInteger(seat) || seat < 1) {
      throw new DomainError("INVALID_SEAT", "El número de lugar registrado no es válido.");
    }
    taken.add(seat);
  }
  const seats: number[] = [];
  let candidate = 1;
  while (seats.length < count) {
    if (capacity !== undefined && candidate > capacity) {
      throw new BoardingError(
        "NOT_ENOUGH_SEATS",
        "No hay suficientes lugares libres dentro de la capacidad de la embarcación.",
        { capacity, requested: count, available: seats.length },
      );
    }
    if (!taken.has(candidate)) {
      seats.push(candidate);
    }
    candidate += 1;
  }
  return seats;
}

/**
 * Boletos restantes que un pasajero puede comprar con QR en una misma salida
 * (máximo `MAX_QR_TICKETS` = 5 boletos activos por salida).
 */
export function remainingQrTickets(activeTickets: number): number {
  if (!Number.isSafeInteger(activeTickets) || activeTickets < 0) {
    throw new DomainError("INVALID_TICKET_COUNT", "La cantidad de boletos activos no es válida.");
  }
  return Math.max(0, MAX_QR_TICKETS - activeTickets);
}

export interface VehicleSpace {
  capacity: number;
  occupied: number;
}

/** Hay espacio para un vehículo en la salida (RF-046). */
export function assertVehicleSpace(space: VehicleSpace | null, spaceOrTypeName: string): void {
  if (!space || space.occupied >= space.capacity) {
    const label = isVehicleSpace(spaceOrTypeName)
      ? vehicleSpaceLabel(spaceOrTypeName)
      : spaceOrTypeName;
    throw new BoardingError(
      "VEHICLE_SPACE_FULL",
      `Ya no hay espacio para ${label.toLowerCase()} en esta embarcación.`,
    );
  }
}

/** Saldo insuficiente: no se cobra y se dice el total y cuánto falta (RF-047). */
export function assertEnoughBalance(balance: Money, fare: Money): void {
  if (balance.isLessThan(fare)) {
    const shortfall = fare.subtract(balance);
    throw new BoardingError(
      "INSUFFICIENT_BALANCE",
      `Saldo insuficiente para cubrir ${fare.format()}: faltan ${shortfall.format()}.`,
      {
        balanceCents: balance.cents,
        fareCents: fare.cents,
        shortfallCents: shortfall.cents,
      },
    );
  }
}
