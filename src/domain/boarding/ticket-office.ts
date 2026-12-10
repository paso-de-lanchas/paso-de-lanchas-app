import { DomainError } from "@/domain/shared/domain-error";
import type { FareCategory, VesselKind } from "@/domain/fares/fare";
import type { FareOption, ResolvedFare } from "@/domain/fares/fare-strategy";
import type { VehicleSpace } from "@/domain/fleet/vehicle-space";
import { Money } from "@/domain/shared/money";

export const MAX_TICKET_SALE_TOTAL_CENTS = 9_999_999_999;

export interface ResolvedTicketOfficeTicket {
  fareId: string;
  category: FareCategory;
  vehicleTypeId: number | null;
  vehicleTypeName: string | null;
  vehicleSpace: VehicleSpace | null;
  amount: Money;
}

export interface TicketOfficeBreakdownLine {
  fareId: string;
  category: FareCategory;
  vehicleTypeId: number | null;
  vehicleTypeName: string | null;
  quantity: number;
  unitAmountCents: number;
  subtotalCents: number;
}

export interface TicketOfficeBreakdown {
  tickets: ResolvedTicketOfficeTicket[];
  lines: TicketOfficeBreakdownLine[];
  total: Money;
  ticketCount: number;
}

export function resolveTicketOfficeFare(
  fareId: string,
  vesselKind: VesselKind,
  fares: readonly FareOption[],
  at: Date,
): ResolvedFare {
  const fare = fares.find(
    (candidate) =>
      candidate.id === fareId &&
      candidate.vesselKind === vesselKind &&
      candidate.validFrom.getTime() <= at.getTime() &&
      (candidate.validTo === null || at.getTime() < candidate.validTo.getTime()),
  );
  if (!fare) {
    throw new DomainError(
      "FARE_NOT_CONFIGURED",
      "La tarifa seleccionada ya no está vigente. Actualiza la pantalla e intenta otra vez.",
    );
  }

  return {
    fareId: fare.id,
    vesselKind: fare.vesselKind,
    category: fare.category,
    vehicleTypeId: fare.vehicleTypeId,
    vehicleSpace: fare.vehicleSpace ?? null,
    vehicleTypeName: fare.vehicleTypeName ?? null,
    amount: fare.amount,
  };
}

/**
 * Resuelve cada boleto seleccionado contra las tarifas vigentes y arma el desglose agrupado
 * por tarifa en el mismo orden en que se recibieron las selecciones.
 */
export function buildTicketOfficeBreakdown(
  selections: readonly { fareId: string }[],
  vesselKind: VesselKind,
  fares: readonly FareOption[],
  at: Date,
): TicketOfficeBreakdown {
  const tickets: ResolvedTicketOfficeTicket[] = [];
  const lineMap = new Map<string, TicketOfficeBreakdownLine>();

  for (const selection of selections) {
    const fare = resolveTicketOfficeFare(selection.fareId, vesselKind, fares, at);
    const vehicleTypeName = fare.vehicleTypeName ?? null;
    tickets.push({
      fareId: fare.fareId,
      category: fare.category,
      vehicleTypeId: fare.vehicleTypeId,
      vehicleTypeName,
      vehicleSpace: fare.vehicleSpace ?? null,
      amount: fare.amount,
    });

    const existing = lineMap.get(fare.fareId);
    if (existing) {
      existing.quantity += 1;
      existing.subtotalCents += fare.amount.cents;
    } else {
      lineMap.set(fare.fareId, {
        fareId: fare.fareId,
        category: fare.category,
        vehicleTypeId: fare.vehicleTypeId,
        vehicleTypeName,
        quantity: 1,
        unitAmountCents: fare.amount.cents,
        subtotalCents: fare.amount.cents,
      });
    }
  }

  const total = tickets.reduce((sum, ticket) => sum.add(ticket.amount), Money.zero());
  if (total.cents > MAX_TICKET_SALE_TOTAL_CENTS) {
    throw new DomainError(
      "INVALID_TICKET_SALE_TOTAL",
      "El total de la venta supera el máximo permitido.",
    );
  }

  return {
    tickets,
    lines: [...lineMap.values()],
    total,
    ticketCount: tickets.length,
  };
}
