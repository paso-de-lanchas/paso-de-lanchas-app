import { z } from "zod";

import { parseInput } from "@/application/shared/input-error";
import { systemClock, type Clock } from "@/application/shared/ports";
import { retryConcurrentUpdate } from "@/application/wallet/retry-concurrent-update";
import { BoardingError, lowestFreeSeats } from "@/domain/boarding/boarding";
import {
  buildTicketOfficeBreakdown,
  type TicketOfficeBreakdown,
} from "@/domain/boarding/ticket-office";
import {
  vehicleSpaceFullMessage,
  type VehicleSpace as VehicleSpaceKind,
} from "@/domain/fleet/vehicle-space";
import { DomainError } from "@/domain/shared/domain-error";

import type {
  LockedDeparture,
  TicketCodeGenerator,
  TicketOfficePreviewStore,
  TicketOfficeStore,
} from "./ports";

export type { TicketCodeGenerator };

const ticketSelectionSchema = z.object({
  fareId: z.string().uuid(),
});

export const sellTicketsSchema = z.object({
  vesselKind: z.enum(["BOAT", "FERRY"]).optional(),
  tickets: z.array(ticketSelectionSchema).min(1, "Agrega al menos un boleto."),
  expectedTotalCents: z.number().int().nonnegative().optional(),
});

export interface TicketOfficeActor {
  adminId: string;
  dockId: string | null;
  deviceId: string | null;
}

export function assertTicketOfficeActor(actor: TicketOfficeActor): {
  adminId: string;
  dockId: string;
  deviceId: string;
} {
  if (!actor.dockId) {
    throw new BoardingError("NO_DOCK_ASSIGNED", "Tu cuenta no tiene un muelle asignado.");
  }
  if (!actor.deviceId) {
    throw new BoardingError(
      "AUTHORIZED_DEVICE_REQUIRED",
      "Registra la venta desde una computadora autorizada del muelle.",
    );
  }
  return { adminId: actor.adminId, dockId: actor.dockId, deviceId: actor.deviceId };
}

/**
 * Validación y cálculo compartido entre la vista previa (solo lectura) y la venta real:
 * límite por operación, salida abordando, cupo de pasajeros, tarifas vigentes y espacios de vehículo.
 */
export async function evaluateTicketOfficeSale<Tx>(
  tx: Tx,
  store: Pick<
    TicketOfficePreviewStore<Tx>,
    "getMaxTicketsPerSale" | "listFares" | "getVehicleSpace"
  >,
  departure: LockedDeparture | null,
  selections: readonly { fareId: string }[],
  at: Date,
): Promise<{ departure: LockedDeparture; breakdown: TicketOfficeBreakdown }> {
  const maxTickets = await store.getMaxTicketsPerSale(tx);
  if (!Number.isSafeInteger(maxTickets) || maxTickets < 1) {
    throw new DomainError(
      "INVALID_TICKET_SALE_LIMIT",
      "La configuración del máximo de boletos por venta no es válida.",
    );
  }
  if (selections.length > maxTickets) {
    throw new DomainError(
      "TICKET_SALE_LIMIT_EXCEEDED",
      `Puedes vender como máximo ${maxTickets} boletos por operación.`,
    );
  }
  if (!departure) {
    throw new BoardingError(
      "NO_DEPARTURE_BOARDING",
      "No hay ninguna embarcación abordando en este muelle.",
    );
  }
  if (departure.occupiedSeats + selections.length > departure.passengerCapacity) {
    throw new BoardingError(
      "DEPARTURE_FULL",
      "No hay suficientes lugares disponibles para vender todos los boletos.",
      { available: departure.passengerCapacity - departure.occupiedSeats },
    );
  }

  const fares = await store.listFares(tx, departure.vesselKind, at);
  const breakdown = buildTicketOfficeBreakdown(selections, departure.vesselKind, fares, at);

  const reservedVehicleSpaces = new Map<VehicleSpaceKind, number>();
  for (const ticket of breakdown.tickets) {
    if (ticket.vehicleTypeId !== null) {
      if (!ticket.vehicleSpace) {
        throw new BoardingError(
          "VEHICLE_SPACE_FULL",
          "No hay espacio configurado para este tipo de vehículo.",
        );
      }
      const space = await store.getVehicleSpace(tx, departure.id, ticket.vehicleSpace);
      const reserved = reservedVehicleSpaces.get(ticket.vehicleSpace) ?? 0;
      if (!space || space.occupied + reserved >= space.capacity) {
        throw new BoardingError("VEHICLE_SPACE_FULL", vehicleSpaceFullMessage(ticket.vehicleSpace));
      }
      reservedVehicleSpaces.set(ticket.vehicleSpace, reserved + 1);
    }
  }

  return { departure, breakdown };
}

export function createSellTickets<Tx>(deps: {
  store: TicketOfficeStore<Tx>;
  ticketCodes: TicketCodeGenerator;
  clock?: Clock;
}) {
  const clock = deps.clock ?? systemClock;

  return async function sellTickets(rawInput: unknown, actor: TicketOfficeActor) {
    const { adminId, dockId, deviceId } = assertTicketOfficeActor(actor);

    const input = parseInput<
      "vesselKind" | "tickets" | "expectedTotalCents",
      typeof sellTicketsSchema
    >(sellTicketsSchema, rawInput);
    const at = clock.now();

    return retryConcurrentUpdate(() =>
      deps.store.run(async (tx) => {
        const locked = await deps.store.lockBoardingDeparture(tx, dockId, input.vesselKind);
        const { departure, breakdown } = await evaluateTicketOfficeSale(
          tx,
          deps.store,
          locked,
          input.tickets,
          at,
        );

        if (
          input.expectedTotalCents !== undefined &&
          breakdown.total.cents !== input.expectedTotalCents
        ) {
          throw new DomainError(
            "TICKET_SALE_TOTAL_CHANGED",
            "La tarifa cambió. Revisa la compra otra vez.",
          );
        }

        const seats = lowestFreeSeats(
          departure.activeSeats,
          breakdown.tickets.length,
          departure.passengerCapacity,
        );
        const resolved = breakdown.tickets.map((ticket, index) => ({
          fareId: ticket.fareId,
          category: ticket.category,
          vehicleTypeId: ticket.vehicleTypeId,
          vehicleSpace: ticket.vehicleSpace,
          amount: ticket.amount,
          seatNumber: seats[index]!,
          ticketCode: deps.ticketCodes.generate(),
        }));

        const total = breakdown.total;
        const cashShiftId = await deps.store.ensureOpenCashShift(tx, {
          adminId,
          deviceId,
          at,
        });
        const sale = await deps.store.createTicketOfficeSale(
          tx,
          {
            departureId: departure.id,
            registeredById: adminId,
            deviceId,
            cashShiftId,
            tickets: resolved,
            total,
            at,
          },
          {
            userId: adminId,
            deviceId,
            action: "TICKET_OFFICE_SALE",
            details: {
              departureId: departure.id,
              dockId,
              cashShiftId,
              ticketCount: resolved.length,
              totalCents: total.cents,
              tickets: resolved.map(({ seatNumber, ticketCode, category, amount }) => ({
                seatNumber,
                ticketCode,
                fareCategory: category,
                amountCents: amount.cents,
              })),
            },
          },
        );

        for (let index = 0; index < resolved.length; index += 1) {
          await deps.store.occupySeat(tx, {
            departureId: departure.id,
            vehicleSpace: resolved[index].vehicleSpace,
            closeWhenFull: departure.occupiedSeats + index + 1 >= departure.passengerCapacity,
            at,
          });
        }

        return {
          saleId: sale.saleId,
          departureId: departure.id,
          vesselName: departure.vesselName,
          destinationDockName: departure.destinationDockName,
          totalCents: total.cents,
          tickets: sale.tickets.map((ticket, index) => ({
            boardingId: ticket.boardingId,
            seatNumber: ticket.seatNumber,
            ticketCode: ticket.ticketCode,
            fareCategory: resolved[index].category,
            amountCents: ticket.amount.cents,
          })),
          departureClosed: departure.occupiedSeats + resolved.length >= departure.passengerCapacity,
        };
      }),
    );
  };
}
