import { z } from "zod";

import { systemClock, type Clock } from "@/application/shared/ports";
import { DomainError } from "@/domain/shared/domain-error";
import { uuidSchema } from "@/domain/shared/validators";

import type { DriverVesselUsageRepository, DriverVesselUsageResult } from "./ports";

const releaseVesselSchema = z.object({
  driverId: uuidSchema("El identificador del chofer no es válido."),
});

export type ReleaseVesselInput = z.infer<typeof releaseVesselSchema>;

/**
 * El chofer deja de usar su embarcación actual ("Dejar de usar").
 * Si tiene una salida en abordaje o en tránsito, rechaza con `CURRENT_VESSEL_BUSY`.
 * Si está en fila (`QUEUED`) con llegada confirmada, rechaza con `QUEUE_EXIT_REQUIRED`.
 * Si está en fila (`QUEUED`) sin llegada confirmada, cancela su lugar y renumera la fila.
 */
export function createReleaseVessel(repo: DriverVesselUsageRepository, clock: Clock = systemClock) {
  return async function releaseVessel(input: ReleaseVesselInput): Promise<DriverVesselUsageResult> {
    const parsed = releaseVesselSchema.safeParse(input);
    if (!parsed.success) {
      throw new DomainError(
        "INVALID_TRIP_INPUT",
        "Los datos para dejar la embarcación son inválidos.",
      );
    }

    if (repo.findCurrentActiveDeparture) {
      const current = await repo.findCurrentActiveDeparture(parsed.data.driverId);
      if (current && current.status === "QUEUED" && current.arrivalConfirmedAt != null) {
        throw new DomainError(
          "QUEUE_EXIT_REQUIRED",
          `Ya estás en la fila de ${current.originDockName}. Solicita al administrador salir de la fila.`,
        );
      }
    }

    return repo.releaseVesselInTx({
      driverId: parsed.data.driverId,
      at: clock.now(),
    });
  };
}
