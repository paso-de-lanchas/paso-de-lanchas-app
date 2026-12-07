import { z } from "zod";
import { DomainError } from "@/domain/shared/domain-error";
import { shortTextSchema, uuidSchema } from "@/domain/shared/validators";
import type { Clock } from "@/application/shared/ports";
import type { DepartureRecord, DepartureRepository } from "./ports";

const rejectArrivalSchema = z.object({
  departureId: uuidSchema("El identificador de la salida no es válido."),
  reason: shortTextSchema({
    min: 3,
    max: 200,
    requiredMessage: "Indica el motivo por el cual la embarcación no está en el muelle.",
  }),
  actor: z.object({
    userId: uuidSchema("El identificador del administrador no es válido."),
    dockId: uuidSchema("Debes tener un muelle asignado.").nullable().optional(),
  }),
});

export type RejectArrivalInput = z.infer<typeof rejectArrivalSchema>;

/**
 * El administrador del muelle de origen indica que la embarcación no está presente:
 * cancela la salida pendiente de confirmación con motivo obligatorio y registra bitácora.
 */
export function createRejectArrival(repo: DepartureRepository, clock: Clock) {
  return async function rejectArrival(input: RejectArrivalInput): Promise<DepartureRecord> {
    const parsed = rejectArrivalSchema.safeParse(input);
    if (!parsed.success) {
      const firstError = parsed.error.issues[0]?.message;
      throw new DomainError(
        "INVALID_REJECT_ARRIVAL_INPUT",
        firstError ?? "Los datos para rechazar la llegada son inválidos.",
      );
    }
    const { departureId, reason, actor } = parsed.data;

    if (!actor.dockId) {
      throw new DomainError(
        "DOCK_ACCESS_DENIED",
        "Debes tener un muelle asignado para rechazar llegadas.",
      );
    }

    const departure = await repo.findDepartureById(departureId);
    if (!departure) {
      throw new DomainError("DEPARTURE_NOT_FOUND", "No se encontró la salida indicada.");
    }

    if (departure.originDockId !== actor.dockId) {
      throw new DomainError(
        "DOCK_ACCESS_DENIED",
        "Solo el administrador del muelle de origen puede rechazar esta llegada.",
      );
    }

    if (departure.status !== "QUEUED" || departure.arrivalConfirmedAt !== null) {
      throw new DomainError(
        "INVALID_DEPARTURE_STATE",
        "Esta llegada ya fue atendida o ya no está pendiente de confirmación.",
      );
    }

    if (!repo.rejectArrivalInTx) {
      throw new DomainError(
        "UNSUPPORTED_OPERATION",
        "El repositorio de salidas no soporta rechazar llegada.",
      );
    }

    return repo.rejectArrivalInTx({
      departureId: departure.id,
      dockId: actor.dockId,
      actorUserId: actor.userId,
      reason,
      rejectedAt: clock.now(),
    });
  };
}
