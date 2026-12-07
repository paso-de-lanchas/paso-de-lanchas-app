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
 * Si está en fila (`QUEUED`), cancela su lugar y renumera la fila del muelle y tipo.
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

    return repo.releaseVesselInTx({
      driverId: parsed.data.driverId,
      at: clock.now(),
    });
  };
}
