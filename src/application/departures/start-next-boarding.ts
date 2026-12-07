import { z } from "zod";
import { DomainError } from "@/domain/shared/domain-error";
import { pickNextInQueue, reorderQueue } from "@/domain/departures/queue";
import type { VesselKind } from "@/domain/fleet/vessel";
import type { AuditLogger, Clock } from "@/application/shared/ports";
import type { DepartureRecord, DepartureRepository } from "./ports";
import type { ScheduleAvailabilityChecker } from "./enqueue-departure";

const startNextSchema = z.object({
  dockId: z.string().trim().min(1),
  vesselKind: z.enum(["BOAT", "FERRY"]),
});

export function createStartNextBoarding(
  repo: DepartureRepository,
  clock: Clock,
  auditLogger: AuditLogger,
  scheduleChecker?: ScheduleAvailabilityChecker,
) {
  return async function startNextBoarding(
    dockId: string,
    vesselKind: VesselKind,
    actorUserId: string | null = null,
  ): Promise<DepartureRecord | null> {
    const parsed = startNextSchema.safeParse({ dockId, vesselKind });
    if (!parsed.success) {
      throw new DomainError(
        "INVALID_DOCK_ID",
        "El identificador del muelle o el tipo de embarcación es inválido.",
      );
    }
    const { dockId: cleanDockId, vesselKind: cleanKind } = parsed.data;
    const now = clock.now();

    if (scheduleChecker) {
      const availability = await scheduleChecker.isServiceOpenAt(cleanDockId, now);
      if (!availability.open) {
        throw new DomainError(
          "SERVICE_CLOSED",
          availability.reason ??
            "No se puede abrir abordaje fuera del horario de servicio del muelle.",
        );
      }
    }

    const updated = await repo.startNextBoardingInTx({
      dockId: cleanDockId,
      vesselKind: cleanKind,
      startedAt: now,
      pickNext: (queued) => pickNextInQueue(queued, cleanKind),
      reorderRemaining: (remaining) => reorderQueue(remaining),
    });

    if (!updated) {
      return null;
    }

    await auditLogger.log({
      userId: actorUserId,
      action: "DEPARTURE_BOARDING_STARTED",
      entity: "departures",
      entityId: updated.id,
      details: {
        dockId: cleanDockId,
        vesselId: updated.vesselId,
        vesselKind: cleanKind,
        startedAt: now.toISOString(),
      },
    });

    return updated;
  };
}
