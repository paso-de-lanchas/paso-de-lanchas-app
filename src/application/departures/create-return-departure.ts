import { assertDepartureTransition } from "@/domain/departures/departure-state";
import { DomainError } from "@/domain/shared/domain-error";
import type { Clock } from "@/application/shared/ports";
import type { DepartureRecord, DepartureRepository } from "./ports";

export interface CreateReturnDepartureInput {
  departureId: string;
  actorUserId: string;
  actorDockId?: string | null;
}

export interface CreateReturnDepartureResult {
  finishedDeparture: DepartureRecord;
  returnDeparture: DepartureRecord;
}

/** Horario del muelle (conservado en firma por compatibilidad; el regreso siempre queda por confirmar). */
export interface ReturnScheduleChecker {
  isServiceOpenAt(dockId: string, at: Date): Promise<{ open: boolean }>;
}

/**
 * Termina el viaje y crea la salida de regreso en el muelle de destino en estado `QUEUED`
 * **sin confirmar llegada** (`arrivalConfirmedAt = null`), todo en una sola transacción:
 * bloquea el muelle de destino, calcula la posición en la fila de ese tipo (`vesselKind`)
 * y registra la bitácora. Nunca pasa sola a `BOARDING`; el admin del muelle de destino
 * confirma la llegada antes de abrir abordaje.
 */
export function createReturnDeparture(
  repo: DepartureRepository,
  clock: Clock,
  _scheduleChecker?: ReturnScheduleChecker,
) {
  void _scheduleChecker;
  return async function returnDepartureUseCase(
    input: CreateReturnDepartureInput,
  ): Promise<CreateReturnDepartureResult> {
    const departureId = input.departureId.trim();
    if (!departureId) {
      throw new DomainError(
        "INVALID_DEPARTURE_ID",
        "El identificador de la salida es obligatorio.",
      );
    }

    const current = await repo.findDepartureById(departureId);
    if (!current) {
      throw new DomainError("DEPARTURE_NOT_FOUND", "No se encontró la salida indicada.");
    }

    if (
      !input.actorDockId ||
      (input.actorDockId !== current.destinationDockId &&
        input.actorDockId !== current.originDockId)
    ) {
      throw new DomainError(
        "DOCK_ACCESS_DENIED",
        "Debes tener un muelle asignado y operar únicamente desde tu muelle.",
      );
    }

    assertDepartureTransition(current.status, "FINISHED");

    const now = clock.now();
    const returnOriginDockId = current.destinationDockId;
    const returnDestinationDockId = current.originDockId;
    const uow = repo.unitOfWork;

    return uow.run(async (tx) => {
      const dockState = await uow.lockDockQueue(tx, returnOriginDockId, current.vesselKind);

      const finishedDeparture = await uow.markDepartureFinished(tx, {
        departureId: current.id,
        finishedAt: now,
        actorUserId: input.actorUserId,
      });

      const returnDeparture = await uow.createReturnQueuedDeparture(tx, {
        vesselId: current.vesselId,
        vesselKind: current.vesselKind,
        driverId: current.driverId,
        originDockId: returnOriginDockId,
        destinationDockId: returnDestinationDockId,
        status: "QUEUED",
        queuePosition: dockState.maxQueuePosition + 1,
        passengerCapacity: current.passengerCapacity,
        returnOfId: current.id,
        arrivalConfirmedAt: null,
        arrivalConfirmedById: null,
        boardingStartedAt: null,
        vehicleCapacities: current.vehicleCapacities.map((vc) => ({
          vehicleTypeId: vc.vehicleTypeId,
          capacity: vc.capacity,
        })),
      });

      await uow.recordAudit(tx, {
        userId: input.actorUserId,
        action: "TRIP_FINISHED_RETURN_QUEUED",
        entity: "departures",
        entityId: returnDeparture.id,
        details: {
          finishedDepartureId: current.id,
          returnDepartureId: returnDeparture.id,
          vesselKind: current.vesselKind,
          originDockId: returnOriginDockId,
          destinationDockId: returnDestinationDockId,
          status: returnDeparture.status,
          queuePosition: returnDeparture.queuePosition,
          arrivalConfirmed: false,
          finishedAt: now.toISOString(),
        },
      });

      return { finishedDeparture, returnDeparture };
    });
  };
}
