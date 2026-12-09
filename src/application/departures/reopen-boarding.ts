import { z } from "zod";

import type { Clock } from "@/application/shared/ports";
import { assessReopenBoarding } from "@/domain/departures/reopen-boarding";
import { DomainError } from "@/domain/shared/domain-error";
import { uuidSchema } from "@/domain/shared/validators";

import type { ScheduleAvailabilityChecker } from "./enqueue-departure";
import type { DepartureRepository, ReopenBoardingResult } from "./ports";

const reopenBoardingSchema = z.object({
  departureId: uuidSchema("El identificador de la salida es inválido."),
  actorUserId: uuidSchema("El identificador del administrador es inválido."),
  actorDockId: uuidSchema("El identificador del muelle es inválido.").nullable().optional(),
});

export type ReopenBoardingInput = z.infer<typeof reopenBoardingSchema>;

/**
 * Reabre el abordaje de una salida en estado `BOARDING_CLOSED` del muelle del administrador.
 * Valida muelle asignado y horario de servicio, y delega la evaluación y actualización atómica
 * (incluyendo la devolución a fila de otra salida vacía y la bitácora) en `reopenBoardingInTx`.
 */
export function createReopenBoarding(
  repo: DepartureRepository,
  clock: Clock,
  scheduleChecker?: ScheduleAvailabilityChecker,
) {
  return async function reopenBoarding(input: ReopenBoardingInput): Promise<ReopenBoardingResult> {
    const parsedResult = reopenBoardingSchema.safeParse(input);
    if (!parsedResult.success) {
      throw new DomainError(
        "INVALID_REOPEN_BOARDING_INPUT",
        parsedResult.error.issues[0]?.message ??
          "Los datos para reabrir el abordaje son inválidos.",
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
    });
  };
}
