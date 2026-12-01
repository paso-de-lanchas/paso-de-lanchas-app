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

/** Horario del muelle: si está cerrado, el regreso se queda en la fila aunque el muelle esté libre. */
export interface ReturnScheduleChecker {
  isServiceOpenAt(dockId: string, at: Date): Promise<{ open: boolean }>;
}

/**
 * Termina el viaje y crea la salida de regreso en el muelle de destino, todo en una transacción:
 * bloquea ese muelle, calcula la posición en la fila con la misma transacción y, si el muelle no
 * tiene ninguna embarcación abordando (y está en horario), el regreso abre su abordaje de inmediato.
 * La bitácora se escribe con la misma transacción (#88).
 */
export function createReturnDeparture(
  repo: DepartureRepository,
  clock: Clock,
  scheduleChecker?: ReturnScheduleChecker,
) {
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
    const serviceOpen = scheduleChecker
      ? (await scheduleChecker.isServiceOpenAt(returnOriginDockId, now)).open
      : true;
    const uow = repo.unitOfWork;

    return uow.run(async (tx) => {
      const dockState = await uow.lockDockQueue(tx, returnOriginDockId);

      const finishedDeparture = await uow.markDepartureFinished(tx, {
        departureId: current.id,
        finishedAt: now,
        actorUserId: input.actorUserId,
      });

      const startsBoarding = !dockState.hasBoarding && dockState.queuedCount === 0 && serviceOpen;

      const returnDeparture = await uow.createReturnQueuedDeparture(tx, {
        vesselId: current.vesselId,
        driverId: current.driverId,
        originDockId: returnOriginDockId,
        destinationDockId: returnDestinationDockId,
        status: startsBoarding ? "BOARDING" : "QUEUED",
        queuePosition: startsBoarding ? null : dockState.maxQueuePosition + 1,
        passengerCapacity: current.passengerCapacity,
        returnOfId: current.id,
        boardingStartedAt: startsBoarding ? now : null,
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
          originDockId: returnOriginDockId,
          destinationDockId: returnDestinationDockId,
          status: returnDeparture.status,
          queuePosition: returnDeparture.queuePosition,
          finishedAt: now.toISOString(),
        },
      });

      // Si el muelle no tenía a nadie abordando pero sí una fila atorada, pasa a abordar la primera.
      const boarding = startsBoarding
        ? returnDeparture
        : !dockState.hasBoarding && serviceOpen
          ? await uow.startQueueHead(tx, returnOriginDockId, now)
          : null;

      if (boarding) {
        await uow.recordAudit(tx, {
          userId: input.actorUserId,
          action: "DEPARTURE_BOARDING_STARTED",
          entity: "departures",
          entityId: boarding.id,
          details: {
            dockId: returnOriginDockId,
            vesselId: boarding.vesselId,
            startedAt: now.toISOString(),
          },
        });
      }

      return { finishedDeparture, returnDeparture };
    });
  };
}
