import { z } from "zod";
import { DomainError } from "@/domain/shared/domain-error";
import { uuidSchema } from "@/domain/shared/validators";
import type { Clock } from "@/application/shared/ports";
import type { ScheduleAvailabilityChecker } from "./enqueue-departure";
import type { DepartureRecord, DepartureRepository } from "./ports";

const confirmArrivalSchema = z.object({
  departureId: uuidSchema("El identificador de la salida no es válido."),
  actor: z.object({
    userId: uuidSchema("El identificador del administrador no es válido."),
    dockId: uuidSchema("Debes tener un muelle asignado.").nullable().optional(),
  }),
});

export type ConfirmArrivalInput = z.infer<typeof confirmArrivalSchema>;

export interface ConfirmArrivalResult {
  departure: DepartureRecord;
  openedBoarding: boolean;
}

/**
 * El administrador del muelle de origen confirma que la embarcación está físicamente ahí.
 * Exige horario de servicio abierto; si no hay otra salida de ese tipo abordando (ni otra
 * confirmada antes en fila), abre el abordaje en la misma transacción.
 */
export function createConfirmArrival(
  repo: DepartureRepository,
  clock: Clock,
  scheduleChecker?: ScheduleAvailabilityChecker,
) {
  return async function confirmArrival(input: ConfirmArrivalInput): Promise<ConfirmArrivalResult> {
    const parsed = confirmArrivalSchema.safeParse(input);
    if (!parsed.success) {
      throw new DomainError(
        "INVALID_CONFIRM_ARRIVAL_INPUT",
        "Los datos para confirmar la llegada son inválidos.",
      );
    }
    const { departureId, actor } = parsed.data;

    if (!actor.dockId) {
      throw new DomainError(
        "DOCK_ACCESS_DENIED",
        "Debes tener un muelle asignado para confirmar llegadas.",
      );
    }

    const departure = await repo.findDepartureById(departureId);
    if (!departure) {
      throw new DomainError("DEPARTURE_NOT_FOUND", "No se encontró la salida indicada.");
    }

    if (departure.originDockId !== actor.dockId) {
      throw new DomainError(
        "DOCK_ACCESS_DENIED",
        "Solo el administrador del muelle de origen puede confirmar esta llegada.",
      );
    }

    if (departure.status !== "QUEUED") {
      throw new DomainError(
        "INVALID_DEPARTURE_STATE",
        "Solo se puede confirmar la llegada de una embarcación en fila.",
      );
    }

    if (departure.arrivalConfirmedAt !== null) {
      throw new DomainError(
        "ARRIVAL_ALREADY_CONFIRMED",
        "La llegada de esta embarcación ya fue confirmada.",
      );
    }

    const now = clock.now();
    if (scheduleChecker) {
      const availability = await scheduleChecker.isServiceOpenAt(departure.originDockId, now);
      if (!availability.open) {
        throw new DomainError(
          "SERVICE_CLOSED",
          availability.reason ??
            "No se puede confirmar llegadas fuera del horario de servicio del muelle.",
        );
      }
    }

    if (!repo.confirmArrivalInTx) {
      throw new DomainError(
        "UNSUPPORTED_OPERATION",
        "El repositorio de salidas no soporta confirmar llegada.",
      );
    }

    return repo.confirmArrivalInTx({
      departureId: departure.id,
      dockId: actor.dockId,
      actorUserId: actor.userId,
      confirmedAt: now,
    });
  };
}
