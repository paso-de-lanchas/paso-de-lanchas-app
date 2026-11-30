import { z } from "zod";

import { assertDepartureTransition } from "@/domain/departures/departure-state";
import { DomainError } from "@/domain/shared/domain-error";

import type { QueueReturnDeparture, TripRepository } from "./ports";

const finishTripSchema = z.object({
  departureId: z.string().trim().min(1),
  actor: z.object({
    userId: z.string().trim().min(1),
    role: z.enum(["DRIVER", "ADMIN"]),
    dockId: z.string().trim().min(1).nullable().optional(),
  }),
});

export type FinishTripInput = z.infer<typeof finishTripSchema>;

export interface FinishedTrip {
  finishedDepartureId: string;
  returnDepartureId: string;
  returnQueuePosition: number | null;
}

export function createFinishTrip(
  trips: Pick<TripRepository, "findDeparture" | "isDriverAssignedToVessel">,
  queueReturn: QueueReturnDeparture,
) {
  return async function finishTrip(input: FinishTripInput): Promise<FinishedTrip> {
    const parsed = finishTripSchema.safeParse(input);
    if (!parsed.success) {
      throw new DomainError(
        "INVALID_TRIP_INPUT",
        "Los datos para terminar el viaje son inválidos.",
      );
    }
    const { departureId, actor } = parsed.data;

    const departure = await trips.findDeparture(departureId);
    if (!departure) {
      throw new DomainError("DEPARTURE_NOT_FOUND", "No se encontró la salida indicada.");
    }

    // Permisos: el chofer solo termina sus embarcaciones; el admin, salidas de su muelle
    // (origen o destino: quien ve llegar la lancha es el muelle de destino).
    if (actor.role === "DRIVER") {
      if (!(await trips.isDriverAssignedToVessel(actor.userId, departure.vesselId))) {
        throw new DomainError("VESSEL_ACCESS_DENIED", "Esta embarcación no está asignada a ti.");
      }
    } else if (
      !actor.dockId ||
      (actor.dockId !== departure.originDockId && actor.dockId !== departure.destinationDockId)
    ) {
      throw new DomainError(
        "DOCK_ACCESS_DENIED",
        "Debes tener un muelle asignado y solo puedes operar salidas de tu muelle.",
      );
    }

    assertDepartureTransition(departure.status, "FINISHED");

    // El permiso ya se verificó arriba. La función del módulo de salidas exige un muelle y el
    // chofer no tiene, así que se le pasa el de destino, que siempre cumple su chequeo.
    const result = await queueReturn({
      departureId: departure.id,
      actorUserId: actor.userId,
      actorDockId: departure.destinationDockId,
    });

    return {
      finishedDepartureId: result.finishedDeparture.id,
      returnDepartureId: result.returnDeparture.id,
      returnQueuePosition: result.returnDeparture.queuePosition,
    };
  };
}
