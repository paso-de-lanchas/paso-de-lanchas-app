import { z } from "zod";

import type { Clock } from "@/application/shared/ports";
import { DomainError } from "@/domain/shared/domain-error";
import { shortTextSchema } from "@/domain/shared/validators";

import type { ServiceRequestKind, ServiceRequestRepository } from "./ports";

const kindSchema = z.enum(["SUSPEND", "RESUME", "EXTRA_ON", "EXTRA_OFF"]);
const reasonSchema = shortTextSchema({
  min: 1,
  max: 300,
  requiredMessage: "El motivo es obligatorio.",
  tooLongMessage: "El motivo no puede exceder 300 caracteres.",
});

const AUDIT_ACTION_BY_KIND: Record<ServiceRequestKind, string> = {
  SUSPEND: "SERVICE_SUSPENDED",
  RESUME: "SERVICE_RESUMED",
  EXTRA_ON: "EXTRA_SERVICE_ENABLED",
  EXTRA_OFF: "EXTRA_SERVICE_DISABLED",
};

export interface ApplyGlobalServiceChangeInput {
  kind: ServiceRequestKind;
  reason: string;
  extraEndsAt?: Date | null;
  actorUserId: string;
  actorRole: "SUPERADMIN";
}

export interface ApplyGlobalServiceChangeResult {
  dockIds: string[];
  closedCount: number;
  createdOverrideIds: string[];
  cancelledPendingRequestsCount: number;
}

/**
 * Aplica suspensión/reanudación o servicio extraordinario a TODOS los muelles en una sola
 * transacción (uso exclusivo del superadministrador) y cierra las solicitudes pendientes
 * del mismo tipo como "Resuelta por el superadministrador".
 */
export function createApplyGlobalServiceChange(repo: ServiceRequestRepository, clock: Clock) {
  return async function applyGlobalServiceChange(
    input: ApplyGlobalServiceChangeInput,
  ): Promise<ApplyGlobalServiceChangeResult> {
    if (input.actorRole !== "SUPERADMIN") {
      throw new DomainError(
        "FORBIDDEN_ROLE",
        "Solo el superadministrador puede aplicar cambios generales de servicio.",
      );
    }

    const kindParsed = kindSchema.safeParse(input.kind);
    if (!kindParsed.success) {
      throw new DomainError("INVALID_SERVICE_REQUEST_KIND", "Tipo de cambio no válido.");
    }
    const kind = kindParsed.data;

    const reasonParsed = reasonSchema.safeParse(input.reason);
    if (!reasonParsed.success) {
      throw new DomainError(
        "OVERRIDE_REASON_REQUIRED",
        reasonParsed.error.issues[0]?.message ?? "El motivo es obligatorio.",
      );
    }
    const reason = reasonParsed.data;

    const now = clock.now();
    const extraEndsAt = kind === "EXTRA_ON" ? (input.extraEndsAt ?? null) : null;
    if (extraEndsAt && extraEndsAt.getTime() <= now.getTime()) {
      throw new DomainError(
        "INVALID_OVERRIDE_WINDOW",
        "La hora de término del servicio extraordinario debe ser posterior al momento actual.",
      );
    }

    return repo.applyGlobalServiceChangeInTx({
      kind,
      reason,
      extraEndsAt,
      actorUserId: input.actorUserId,
      now,
      auditAction: AUDIT_ACTION_BY_KIND[kind],
    });
  };
}
