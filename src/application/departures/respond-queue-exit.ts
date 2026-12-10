import { z } from "zod";

import type { Clock } from "@/application/shared/ports";
import { DomainError } from "@/domain/shared/domain-error";
import { shortTextSchema, uuidSchema } from "@/domain/shared/validators";

import type { ConfirmQueueExitResult, DepartureRecord, DepartureRepository } from "./ports";

const confirmQueueExitSchema = z.object({
  departureId: uuidSchema("El identificador de la salida es inválido."),
  actorUserId: uuidSchema("El identificador del administrador es inválido."),
  actorDockId: uuidSchema("El identificador del muelle es inválido.").nullable().optional(),
  actorDeviceId: uuidSchema("El identificador de la computadora es inválido.")
    .nullable()
    .optional(),
});

const rejectQueueExitSchema = z.object({
  departureId: uuidSchema("El identificador de la salida es inválido."),
  reason: shortTextSchema({
    min: 3,
    max: 200,
    requiredMessage: "Indica el motivo del rechazo (entre 3 y 200 caracteres).",
  }),
  actorUserId: uuidSchema("El identificador del administrador es inválido."),
  actorDockId: uuidSchema("El identificador del muelle es inválido.").nullable().optional(),
});

export type ConfirmQueueExitInput = z.infer<typeof confirmQueueExitSchema>;
export type RejectQueueExitInput = z.infer<typeof rejectQueueExitSchema>;

/**
 * El administrador del muelle de origen confirma la solicitud del chofer para salir de la fila:
 * cancela la salida con motivo «El chofer salió de la fila», reembolsa boletos apartados (ADR 0011)
 * si los hay, renumera la fila, limpia la solicitud y registra `QUEUE_EXIT_CONFIRMED`.
 */
export function createConfirmQueueExit(repo: DepartureRepository, clock: Clock) {
  return async function confirmQueueExit(
    input: ConfirmQueueExitInput,
  ): Promise<ConfirmQueueExitResult> {
    const parsedResult = confirmQueueExitSchema.safeParse(input);
    if (!parsedResult.success) {
      throw new DomainError(
        "INVALID_QUEUE_EXIT_INPUT",
        parsedResult.error.issues[0]?.message ??
          "Los datos para confirmar la salida de la fila son inválidos.",
      );
    }
    const parsed = parsedResult.data;

    const departure = await repo.findDepartureById(parsed.departureId);
    if (!departure) {
      throw new DomainError("DEPARTURE_NOT_FOUND", "No se encontró la salida indicada.");
    }

    if (!parsed.actorDockId || parsed.actorDockId !== departure.originDockId) {
      throw new DomainError(
        "DOCK_ACCESS_DENIED",
        "Debes tener un muelle asignado y solo puedes operar salidas de tu muelle.",
      );
    }

    if (departure.status !== "QUEUED") {
      throw new DomainError("INVALID_DEPARTURE_STATE", "La salida ya no está formada en la fila.");
    }

    if (departure.arrivalConfirmedAt == null) {
      throw new DomainError(
        "ARRIVAL_NOT_CONFIRMED",
        "La llegada de esta embarcación aún no está confirmada.",
      );
    }

    if (departure.queueExitRequestedAt == null) {
      throw new DomainError(
        "QUEUE_EXIT_NOT_REQUESTED",
        "Esta salida no tiene una solicitud pendiente para salir de la fila.",
      );
    }

    if (!repo.confirmQueueExitInTx) {
      throw new DomainError(
        "UNSUPPORTED_OPERATION",
        "El repositorio de salidas no soporta confirmar salidas de la fila.",
      );
    }

    return repo.confirmQueueExitInTx({
      departureId: departure.id,
      dockId: parsed.actorDockId,
      actorUserId: parsed.actorUserId,
      ...(parsed.actorDeviceId !== undefined ? { actorDeviceId: parsed.actorDeviceId } : {}),
      confirmedAt: clock.now(),
    });
  };
}

/**
 * El administrador del muelle de origen rechaza la solicitud para salir de la fila con motivo
 * obligatorio (3–200 caracteres), limpia la solicitud y registra `QUEUE_EXIT_REJECTED`.
 */
export function createRejectQueueExit(repo: DepartureRepository, clock: Clock) {
  return async function rejectQueueExit(input: RejectQueueExitInput): Promise<DepartureRecord> {
    const parsedResult = rejectQueueExitSchema.safeParse(input);
    if (!parsedResult.success) {
      throw new DomainError(
        "INVALID_QUEUE_EXIT_INPUT",
        parsedResult.error.issues[0]?.message ??
          "Los datos para rechazar la solicitud de salir de la fila son inválidos.",
      );
    }
    const parsed = parsedResult.data;

    const departure = await repo.findDepartureById(parsed.departureId);
    if (!departure) {
      throw new DomainError("DEPARTURE_NOT_FOUND", "No se encontró la salida indicada.");
    }

    if (!parsed.actorDockId || parsed.actorDockId !== departure.originDockId) {
      throw new DomainError(
        "DOCK_ACCESS_DENIED",
        "Solo el administrador del muelle de origen puede rechazar esta solicitud.",
      );
    }

    if (departure.status !== "QUEUED") {
      throw new DomainError("INVALID_DEPARTURE_STATE", "La salida ya no está formada en la fila.");
    }

    if (departure.queueExitRequestedAt == null) {
      throw new DomainError(
        "QUEUE_EXIT_NOT_REQUESTED",
        "Esta salida no tiene una solicitud pendiente para salir de la fila.",
      );
    }

    if (!repo.rejectQueueExitInTx) {
      throw new DomainError(
        "UNSUPPORTED_OPERATION",
        "El repositorio de salidas no soporta rechazar solicitudes de salir de la fila.",
      );
    }

    return repo.rejectQueueExitInTx({
      departureId: departure.id,
      dockId: parsed.actorDockId,
      actorUserId: parsed.actorUserId,
      reason: parsed.reason,
      rejectedAt: clock.now(),
    });
  };
}
