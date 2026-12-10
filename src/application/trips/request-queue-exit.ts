import { z } from "zod";

import type { Clock } from "@/application/shared/ports";
import { DomainError } from "@/domain/shared/domain-error";

import type { TripDeparture, TripRepository } from "./ports";

const queueExitInputSchema = z.object({
  departureId: z.string().trim().min(1),
  driverId: z.string().trim().min(1),
});

export type RequestQueueExitInput = z.infer<typeof queueExitInputSchema>;
export type CancelQueueExitRequestInput = z.infer<typeof queueExitInputSchema>;

/**
 * El chofer solicita al administrador del muelle de origen permiso para salir de la fila
 * cuando su llegada ya fue confirmada (`QUEUED` con `arrivalConfirmedAt` no nulo).
 */
export function createRequestQueueExit(repo: TripRepository, clock: Clock) {
  return async function requestQueueExit(input: RequestQueueExitInput): Promise<TripDeparture> {
    const parsed = queueExitInputSchema.safeParse(input);
    if (!parsed.success) {
      throw new DomainError(
        "INVALID_TRIP_INPUT",
        "Los datos para solicitar salir de la fila son inválidos.",
      );
    }
    const { departureId, driverId } = parsed.data;

    const departure = await repo.findDeparture(departureId);
    if (!departure) {
      throw new DomainError("DEPARTURE_NOT_FOUND", "No se encontró la salida indicada.");
    }

    const assigned = await repo.isDriverAssignedToVessel(driverId, departure.vesselId);
    if (!assigned) {
      throw new DomainError("VESSEL_ACCESS_DENIED", "Esta embarcación no está asignada a ti.");
    }

    if (
      repo.isDriverUsingVessel &&
      !(await repo.isDriverUsingVessel(driverId, departure.vesselId))
    ) {
      throw new DomainError(
        "VESSEL_NOT_IN_USE",
        "Primero elige esta embarcación con «Usar esta embarcación».",
      );
    }

    if (departure.status !== "QUEUED") {
      throw new DomainError(
        "INVALID_DEPARTURE_STATE",
        "Solo puedes solicitar salir de la fila cuando estás formado en fila.",
      );
    }

    if (departure.arrivalConfirmedAt == null) {
      throw new DomainError(
        "ARRIVAL_NOT_CONFIRMED",
        "Tu llegada aún no está confirmada; puedes cambiar de muelle o dejar de usar directamente.",
      );
    }

    if (departure.queueExitRequestedAt != null) {
      throw new DomainError(
        "QUEUE_EXIT_ALREADY_REQUESTED",
        "Ya enviaste una solicitud para salir de la fila.",
      );
    }

    if (!repo.requestQueueExitInTx) {
      throw new DomainError(
        "UNSUPPORTED_OPERATION",
        "El repositorio de viajes no soporta solicitudes para salir de la fila.",
      );
    }

    const now = clock.now();
    return repo.requestQueueExitInTx({
      departureId: departure.id,
      requestedAt: now,
      requestedById: driverId,
      audit: {
        userId: driverId,
        action: "QUEUE_EXIT_REQUESTED",
        details: {
          vesselId: departure.vesselId,
          originDockId: departure.originDockId,
          requestedAt: now.toISOString(),
        },
      },
    });
  };
}

/**
 * El chofer cancela su solicitud para salir de la fila antes de que el administrador responda.
 */
export function createCancelQueueExitRequest(repo: TripRepository) {
  return async function cancelQueueExitRequest(
    input: CancelQueueExitRequestInput,
  ): Promise<TripDeparture> {
    const parsed = queueExitInputSchema.safeParse(input);
    if (!parsed.success) {
      throw new DomainError(
        "INVALID_TRIP_INPUT",
        "Los datos para cancelar la solicitud son inválidos.",
      );
    }
    const { departureId, driverId } = parsed.data;

    const departure = await repo.findDeparture(departureId);
    if (!departure) {
      throw new DomainError("DEPARTURE_NOT_FOUND", "No se encontró la salida indicada.");
    }

    const assigned = await repo.isDriverAssignedToVessel(driverId, departure.vesselId);
    if (!assigned) {
      throw new DomainError("VESSEL_ACCESS_DENIED", "Esta embarcación no está asignada a ti.");
    }

    if (
      repo.isDriverUsingVessel &&
      !(await repo.isDriverUsingVessel(driverId, departure.vesselId))
    ) {
      throw new DomainError(
        "VESSEL_NOT_IN_USE",
        "Primero elige esta embarcación con «Usar esta embarcación».",
      );
    }

    if (departure.status !== "QUEUED") {
      throw new DomainError("INVALID_DEPARTURE_STATE", "La salida ya no está formada en la fila.");
    }

    if (departure.queueExitRequestedAt == null) {
      throw new DomainError(
        "QUEUE_EXIT_NOT_REQUESTED",
        "No hay una solicitud de salir de la fila pendiente para cancelar.",
      );
    }

    if (!repo.clearQueueExitRequestInTx) {
      throw new DomainError(
        "UNSUPPORTED_OPERATION",
        "El repositorio de viajes no soporta cancelar solicitudes de salir de la fila.",
      );
    }

    return repo.clearQueueExitRequestInTx({
      departureId: departure.id,
      audit: {
        userId: driverId,
        action: "QUEUE_EXIT_REQUEST_CANCELLED",
        details: {
          vesselId: departure.vesselId,
          originDockId: departure.originDockId,
        },
      },
    });
  };
}
