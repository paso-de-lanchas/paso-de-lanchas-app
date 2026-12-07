import { z } from "zod";

import { DomainError } from "@/domain/shared/domain-error";
import { shortTextSchema } from "@/domain/shared/validators";
import { canStartTrip } from "@/domain/trips/trip-rules";

import type { TripDeparture, TripRepository } from "./ports";

const rejectTripStartSchema = z.object({
  departureId: z.string().trim().min(1),
  reason: shortTextSchema({
    min: 3,
    max: 200,
    requiredMessage: "Indica el motivo del rechazo (entre 3 y 200 caracteres).",
  }),
  actor: z.object({
    userId: z.string().trim().min(1),
    dockId: z.string().trim().min(1).nullable().optional(),
  }),
});

export type RejectTripStartInput = z.infer<typeof rejectTripStartSchema>;

/**
 * El administrador del muelle de origen rechaza la solicitud de salida del chofer con motivo
 * obligatorio (3–200 caracteres). Limpia la solicitud y registra `TRIP_START_REJECTED` en bitácora.
 */
export function createRejectTripStart(repo: TripRepository) {
  return async function rejectTripStart(input: RejectTripStartInput): Promise<TripDeparture> {
    const parsed = rejectTripStartSchema.safeParse(input);
    if (!parsed.success) {
      const firstError = parsed.error.issues[0]?.message;
      throw new DomainError(
        "INVALID_REJECT_START_INPUT",
        firstError ?? "Los datos para rechazar la salida son inválidos.",
      );
    }
    const { departureId, reason, actor } = parsed.data;

    if (!actor.dockId) {
      throw new DomainError(
        "DOCK_ACCESS_DENIED",
        "Debes tener un muelle asignado para rechazar solicitudes de salida.",
      );
    }

    const departure = await repo.findDeparture(departureId);
    if (!departure) {
      throw new DomainError("DEPARTURE_NOT_FOUND", "No se encontró la salida indicada.");
    }

    if (departure.originDockId !== actor.dockId) {
      throw new DomainError(
        "DOCK_ACCESS_DENIED",
        "Solo el administrador del muelle de origen puede rechazar esta solicitud.",
      );
    }

    if (!canStartTrip(departure.status)) {
      throw new DomainError(
        "INVALID_DEPARTURE_STATE",
        "La salida ya no está esperando confirmación.",
      );
    }

    if (departure.startRequestedAt === null) {
      throw new DomainError(
        "START_NOT_REQUESTED",
        "Esta salida no tiene una solicitud de salida pendiente.",
      );
    }

    if (!repo.clearTripStartRequestInTx) {
      throw new DomainError(
        "UNSUPPORTED_OPERATION",
        "El repositorio de viajes no soporta rechazar solicitudes de salida.",
      );
    }

    return repo.clearTripStartRequestInTx({
      departureId: departure.id,
      audit: {
        userId: actor.userId,
        action: "TRIP_START_REJECTED",
        details: {
          reason,
          requestedBy: departure.startRequestedById,
          rejectedBy: actor.userId,
          vesselId: departure.vesselId,
          originDockId: departure.originDockId,
        },
      },
    });
  };
}
