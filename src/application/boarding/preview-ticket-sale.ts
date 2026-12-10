import { parseInput } from "@/application/shared/input-error";
import { systemClock, type Clock } from "@/application/shared/ports";
import type { TicketOfficeBreakdownLine } from "@/domain/boarding/ticket-office";
import type { VesselKind } from "@/domain/fares/fare";

import type { TicketOfficePreviewStore } from "./ports";
import {
  assertTicketOfficeActor,
  evaluateTicketOfficeSale,
  sellTicketsSchema,
  type TicketOfficeActor,
} from "./sell-tickets";

export interface TicketSalePreview {
  departureId: string;
  vesselKind: VesselKind;
  vesselName: string;
  destinationDockName: string;
  availableSeats: number;
  passengerCapacity: number;
  occupiedSeats: number;
  ticketCount: number;
  totalCents: number;
  lines: TicketOfficeBreakdownLine[];
}

/**
 * Vista previa de venta en efectivo (solo lectura): valida salida, cupo y tarifas vigentes
 * sin abrir turno de caja, sin bloquear la salida ni registrar ninguna venta.
 */
export function createPreviewTicketSale<Tx>(deps: {
  store: TicketOfficePreviewStore<Tx>;
  clock?: Clock;
}) {
  const clock = deps.clock ?? systemClock;

  return async function previewTicketSale(
    rawInput: unknown,
    actor: TicketOfficeActor,
  ): Promise<TicketSalePreview> {
    const { dockId } = assertTicketOfficeActor(actor);

    const input = parseInput<
      "vesselKind" | "tickets" | "expectedTotalCents",
      typeof sellTicketsSchema
    >(sellTicketsSchema, rawInput);
    const at = clock.now();

    return deps.store.run(async (tx) => {
      const current = deps.store.findBoardingDeparture
        ? await deps.store.findBoardingDeparture(tx, dockId, input.vesselKind)
        : await deps.store.lockBoardingDeparture(tx, dockId, input.vesselKind);

      const { departure, breakdown } = await evaluateTicketOfficeSale(
        tx,
        deps.store,
        current,
        input.tickets,
        at,
      );

      return {
        departureId: departure.id,
        vesselKind: departure.vesselKind,
        vesselName: departure.vesselName,
        destinationDockName: departure.destinationDockName,
        availableSeats: Math.max(0, departure.passengerCapacity - departure.occupiedSeats),
        passengerCapacity: departure.passengerCapacity,
        occupiedSeats: departure.occupiedSeats,
        ticketCount: breakdown.ticketCount,
        totalCents: breakdown.total.cents,
        lines: breakdown.lines,
      };
    });
  };
}
