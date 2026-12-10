import { z } from "zod";

import { systemClock, type Clock } from "@/application/shared/ports";
import { DomainError } from "@/domain/shared/domain-error";
import { uuidSchema } from "@/domain/shared/validators";

import type { DriverVesselUsageRepository, DriverVesselUsageResult } from "./ports";

const useVesselSchema = z.object({
  driverId: uuidSchema("El identificador del chofer no es válido."),
  vesselId: uuidSchema("El identificador de la embarcación no es válido."),
});

export type UseVesselInput = z.infer<typeof useVesselSchema>;

/**
 * El chofer elige con qué embarcación trabaja ("Usar esta embarcación").
 * Reglas: solo una embarcación en uso por chofer y un solo chofer por embarcación.
 * Si el chofer tenía otra en uso en fila (`QUEUED`) sin llegada confirmada, cancela su lugar y
 * renumera la fila; si su llegada ya fue confirmada, exige permiso del admin (`QUEUE_EXIT_REQUIRED`);
 * si la otra está en abordaje o en tránsito, rechaza el cambio con `CURRENT_VESSEL_BUSY`.
 */
export function createUseVessel(repo: DriverVesselUsageRepository, clock: Clock = systemClock) {
  return async function takeVessel(input: UseVesselInput): Promise<DriverVesselUsageResult> {
    const parsed = useVesselSchema.safeParse(input);
    if (!parsed.success) {
      throw new DomainError(
        "INVALID_TRIP_INPUT",
        "Los datos para elegir embarcación son inválidos.",
      );
    }

    if (repo.findCurrentActiveDeparture) {
      const current = await repo.findCurrentActiveDeparture(parsed.data.driverId);
      if (
        current &&
        current.vesselId !== parsed.data.vesselId &&
        current.status === "QUEUED" &&
        current.arrivalConfirmedAt != null
      ) {
        throw new DomainError(
          "QUEUE_EXIT_REQUIRED",
          `Ya estás en la fila de ${current.originDockName}. Solicita al administrador salir de la fila.`,
        );
      }
    }

    return repo.useVesselInTx({
      driverId: parsed.data.driverId,
      vesselId: parsed.data.vesselId,
      at: clock.now(),
    });
  };
}
