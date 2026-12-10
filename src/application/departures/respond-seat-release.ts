import { z } from "zod";

import type { Clock } from "@/application/shared/ports";
import { assessReopenBoarding } from "@/domain/departures/reopen-boarding";
import { DomainError } from "@/domain/shared/domain-error";
import { shortTextSchema, uuidSchema } from "@/domain/shared/validators";

import type { ScheduleAvailabilityChecker } from "./enqueue-departure";
import type { DepartureRecord, DepartureRepository, ReopenBoardingResult } from "./ports";

const confirmSeatReleaseSchema = z.object({
  departureId: uuidSchema("El identificador de la salida es inválido."),
  actorUserId: uuidSchema("El identificador del administrador es inválido."),
  actorDockId: uuidSchema("El identificador del muelle es inválido.").nullable().optional(),
});

const rejectSeatReleaseSchema = z.object({
  departureId: uuidSchema("El identificador de la salida es inválido."),
  reason: shortTextSchema({
    min: 3,
    max: 200,
    requiredMessage: "Indica el motivo del rechazo (entre 3 y 200 caracteres).",
  }),
  actorUserId: uuidSchema("El identificador del administrador es inválido."),
  actorDockId: uuidSchema("El identificador del muelle es inválido.").nullable().optional(),
});

export type ConfirmSeatReleaseInput = z.infer<typeof confirmSeatReleaseSchema>;
export type RejectSeatReleaseInput = z.infer<typeof rejectSeatReleaseSchema>;

/**
 * El administrador del muelle de origen confirma el aviso de asiento libre del chofer
 * reabriendo el abordaje con la regla de ADR 0009 (degrada la siguiente vacía o rechaza si
 * tiene pasajeros), limpia la solicitud y registra `SEAT_RELEASE_CONFIRMED`.
 */
export function createConfirmSeatRelease(
  repo: DepartureRepository,
  clock: Clock,
  scheduleChecker?: ScheduleAvailabilityChecker,
) {
  return async function confirmSeatRelease(
    input: ConfirmSeatReleaseInput,
  ): Promise<ReopenBoardingResult> {
    const parsedResult = confirmSeatReleaseSchema.safeParse(input);
    if (!parsedResult.success) {
      throw new DomainError(
        "INVALID_SEAT_RELEASE_INPUT",
        parsedResult.error.issues[0]?.message ??
          "Los datos para confirmar el asiento libre son inválidos.",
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

    if (departure.vesselKind !== "BOAT") {
      throw new DomainError(
        "FERRY_NOT_ALLOWED",
        "El aviso de asiento libre solo aplica a lanchas.",
      );
    }

    if (departure.seatReleaseRequestedAt == null) {
      throw new DomainError(
        "SEAT_RELEASE_NOT_REQUESTED",
        "Esta salida no tiene un aviso de asiento libre pendiente.",
      );
    }

    const now = clock.now();
    if (scheduleChecker) {
      const availability = await scheduleChecker.isServiceOpenAt(departure.originDockId, now);
      if (!availability.open) {
        throw new DomainError(
          "SERVICE_CLOSED",
          availability.reason ??
            "No se puede reabrir el abordaje fuera del horario de servicio del muelle.",
        );
      }
    }

    if (!repo.reopenBoardingInTx) {
      throw new DomainError(
        "UNSUPPORTED_OPERATION",
        "El repositorio de salidas no soporta reabrir el abordaje.",
      );
    }

    return repo.reopenBoardingInTx({
      departureId: departure.id,
      dockId: parsed.actorDockId,
      actorUserId: parsed.actorUserId,
      reopenedAt: now,
      assess: assessReopenBoarding,
      confirmSeatRelease: true,
    });
  };
}

/**
 * El administrador del muelle de origen rechaza el aviso de asiento libre con motivo obligatorio
 * (3–200 caracteres), limpia la solicitud y registra `SEAT_RELEASE_REJECTED`.
 */
export function createRejectSeatRelease(repo: DepartureRepository, clock: Clock) {
  return async function rejectSeatRelease(input: RejectSeatReleaseInput): Promise<DepartureRecord> {
    const parsedResult = rejectSeatReleaseSchema.safeParse(input);
    if (!parsedResult.success) {
      throw new DomainError(
        "INVALID_SEAT_RELEASE_INPUT",
        parsedResult.error.issues[0]?.message ??
          "Los datos para rechazar el aviso de asiento libre son inválidos.",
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
        "Solo el administrador del muelle de origen puede rechazar este aviso.",
      );
    }

    if (departure.status !== "BOARDING_CLOSED") {
      throw new DomainError(
        "INVALID_DEPARTURE_STATE",
        "La salida ya no está con abordaje cerrado.",
      );
    }

    if (departure.seatReleaseRequestedAt == null) {
      throw new DomainError(
        "SEAT_RELEASE_NOT_REQUESTED",
        "Esta salida no tiene un aviso de asiento libre pendiente.",
      );
    }

    if (!repo.rejectSeatReleaseInTx) {
      throw new DomainError(
        "UNSUPPORTED_OPERATION",
        "El repositorio de salidas no soporta rechazar avisos de asiento libre.",
      );
    }

    return repo.rejectSeatReleaseInTx({
      departureId: departure.id,
      dockId: parsed.actorDockId,
      actorUserId: parsed.actorUserId,
      reason: parsed.reason,
      rejectedAt: clock.now(),
    });
  };
}
