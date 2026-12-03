import type { AuditLogger, Clock } from "@/application/shared/ports";
import { DomainError } from "@/domain/shared/domain-error";

import type { DockServiceOverrideRecord, ScheduleRepository } from "./ports";

export interface SetServiceSuspensionInput {
  dockId: string;
  suspended: boolean;
  reason: string;
  actorUserId: string;
  actorDockId: string | null;
}

export interface SetServiceSuspensionResult {
  suspended: boolean;
  override: DockServiceOverrideRecord | null;
  closedCount: number;
}

export function createSetServiceSuspension(
  repo: ScheduleRepository,
  clock: Clock,
  auditLogger: AuditLogger,
) {
  return async function setServiceSuspension(
    input: SetServiceSuspensionInput,
  ): Promise<SetServiceSuspensionResult> {
    const dockId = input.dockId.trim();
    const reason = input.reason.trim();

    if (!dockId) {
      throw new DomainError("INVALID_DOCK_ID", "El identificador del muelle es obligatorio.");
    }
    if (!input.actorDockId || input.actorDockId.trim() !== dockId) {
      throw new DomainError(
        "DOCK_ACCESS_DENIED",
        "Solo puedes suspender o reanudar el servicio de tu muelle asignado.",
      );
    }
    if (!reason) {
      throw new DomainError(
        "OVERRIDE_REASON_REQUIRED",
        "El motivo es obligatorio para suspender o reanudar el servicio.",
      );
    }

    const now = clock.now();

    if (input.suspended) {
      const closedCount = await repo.closeActiveOverrides({
        dockId,
        type: "SUSPENSION",
        endedAt: now,
      });
      const override = await repo.createOverride({
        dockId,
        type: "SUSPENSION",
        reason,
        startsAt: now,
        endsAt: null,
        createdById: input.actorUserId,
      });
      await auditLogger.log({
        userId: input.actorUserId,
        action: "SERVICE_SUSPENDED",
        entity: "dock_service_overrides",
        entityId: override.id,
        details: { dockId, reason, startsAt: now.toISOString() },
      });
      return { suspended: true, override, closedCount };
    }

    const closedCount = await repo.closeActiveOverrides({
      dockId,
      type: "SUSPENSION",
      endedAt: now,
    });
    await auditLogger.log({
      userId: input.actorUserId,
      action: "SERVICE_RESUMED",
      entity: "dock_service_overrides",
      entityId: dockId,
      details: { dockId, reason, closedCount, endedAt: now.toISOString() },
    });
    return { suspended: false, override: null, closedCount };
  };
}
