import { z } from "zod";
import { DomainError } from "@/domain/shared/domain-error";
import { uuidSchema } from "@/domain/shared/validators";
import type { Clock } from "@/application/shared/ports";
import type { DepartureRecord, DepartureRepository } from "./ports";

const declareDriverDockSchema = z.object({
  driverId: uuidSchema("El identificador del chofer no es válido."),
  vesselId: uuidSchema("El identificador de la embarcación no es válido."),
  dockId: uuidSchema("El identificador del muelle no es válido."),
});

export type DeclareDriverDockInput = z.infer<typeof declareDriverDockSchema>;

export interface DeclareDriverDockResult {
  departure: DepartureRecord;
  cancelledPreviousId: string | null;
}

/**
 * Permite al chofer declarar en qué muelle está con su embarcación (incluye "vuelta vacía"
 * si estaba en fila en el otro muelle). Está permitido incluso fuera de horario de servicio
 * para que el chofer avise su ubicación; la llegada queda "Por confirmar llegada" hasta que el
 * administrador del muelle la confirme.
 */
export function createDeclareDriverDock(repo: DepartureRepository, clock: Clock) {
  return async function declareDriverDock(
    input: DeclareDriverDockInput,
  ): Promise<DeclareDriverDockResult> {
    const parsed = declareDriverDockSchema.safeParse(input);
    if (!parsed.success) {
      throw new DomainError(
        "INVALID_DECLARE_DOCK_INPUT",
        "Los datos para declarar tu muelle son inválidos.",
      );
    }
    const { driverId, vesselId, dockId } = parsed.data;

    const vessel = await repo.findEligibleVessel(vesselId);
    if (!vessel) {
      throw new DomainError("VESSEL_NOT_FOUND", "No se encontró la embarcación indicada.");
    }

    if (vessel.status !== "ACTIVE") {
      throw new DomainError(
        "VESSEL_NOT_ACTIVE",
        "Solo puedes declarar muelle con una embarcación activa.",
      );
    }

    const assigned = repo.isDriverAssignedToVessel
      ? await repo.isDriverAssignedToVessel(driverId, vessel.id)
      : vessel.activeDriverId === driverId;
    if (!assigned) {
      throw new DomainError("VESSEL_ACCESS_DENIED", "Esta embarcación no está asignada a ti.");
    }

    if (repo.isDriverUsingVessel && !(await repo.isDriverUsingVessel(driverId, vessel.id))) {
      throw new DomainError(
        "VESSEL_NOT_IN_USE",
        "Primero elige esta embarcación con «Usar esta embarcación».",
      );
    }

    const docks = await repo.listDocks();
    const originDock = docks.find((d) => d.id === dockId);
    if (!originDock) {
      throw new DomainError("DOCK_NOT_FOUND", "No se encontró el muelle seleccionado.");
    }
    const destinationDock = docks.find((d) => d.id !== dockId);
    if (!destinationDock) {
      throw new DomainError("DOCK_NOT_FOUND", "No se encontró el muelle de destino.");
    }

    if (repo.findActiveDepartureByVessel) {
      const active = await repo.findActiveDepartureByVessel(vessel.id);
      if (active && active.status === "QUEUED" && active.arrivalConfirmedAt != null) {
        const currentDockName =
          docks.find((d) => d.id === active.originDockId)?.name ?? "tu muelle";
        throw new DomainError(
          "QUEUE_EXIT_REQUIRED",
          `Ya estás en la fila de ${currentDockName}. Solicita al administrador salir de la fila.`,
        );
      }
    }

    if (!repo.declareDriverDockInTx) {
      throw new DomainError(
        "UNSUPPORTED_OPERATION",
        "El repositorio de salidas no soporta declarar muelle.",
      );
    }

    return repo.declareDriverDockInTx({
      driverId,
      vesselId: vessel.id,
      vesselKind: vessel.kind,
      dockId: originDock.id,
      destinationDockId: destinationDock.id,
      passengerCapacity: vessel.passengerCapacity,
      vehicleCapacities: vessel.kind === "FERRY" ? vessel.vehicleCapacities : [],
      declaredAt: clock.now(),
    });
  };
}
