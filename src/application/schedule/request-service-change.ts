import { z } from "zod";

import type { Clock } from "@/application/shared/ports";
import { DomainError } from "@/domain/shared/domain-error";
import { shortTextSchema, uuidSchema } from "@/domain/shared/validators";

import type {
  DockServiceRequestRecord,
  ServiceRequestKind,
  ServiceRequestRepository,
} from "./ports";

const kindSchema = z.enum(["SUSPEND", "RESUME", "EXTRA_ON", "EXTRA_OFF"]);
const reasonSchema = shortTextSchema({
  min: 1,
  max: 300,
  requiredMessage: "El motivo es obligatorio.",
  tooLongMessage: "El motivo no puede exceder 300 caracteres.",
});

export interface RequestServiceChangeInput {
  kind: ServiceRequestKind;
  reason: string;
  extraEndsAt?: Date | null;
  actorUserId: string;
  actorDockId: string | null;
}

export function createRequestServiceChange(repo: ServiceRequestRepository, clock: Clock) {
  return async function requestServiceChange(
    input: RequestServiceChangeInput,
  ): Promise<DockServiceRequestRecord> {
    const kindParsed = kindSchema.safeParse(input.kind);
    if (!kindParsed.success) {
      throw new DomainError("INVALID_SERVICE_REQUEST_KIND", "Tipo de solicitud no válido.");
    }
    const kind = kindParsed.data;

    const actorDockParsed = uuidSchema(
      "Debes tener un muelle asignado para enviar solicitudes.",
    ).safeParse(input.actorDockId ?? "");
    if (!actorDockParsed.success) {
      throw new DomainError(
        "DOCK_ACCESS_DENIED",
        "Debes tener un muelle asignado para enviar solicitudes de servicio.",
      );
    }
    const requestingDockId = actorDockParsed.data;

    const reasonParsed = reasonSchema.safeParse(input.reason);
    if (!reasonParsed.success) {
      throw new DomainError(
        "INVALID_SERVICE_REQUEST_REASON",
        reasonParsed.error.issues[0]?.message ?? "El motivo es obligatorio.",
      );
    }
    const reason = reasonParsed.data;

    const now = clock.now();
    let extraEndsAt: Date | null = null;
    if (kind === "EXTRA_ON") {
      if (
        !(input.extraEndsAt instanceof Date) ||
        Number.isNaN(input.extraEndsAt.getTime()) ||
        input.extraEndsAt.getTime() <= now.getTime()
      ) {
        throw new DomainError(
          "INVALID_EXTRA_ENDS_AT",
          "Indica una hora de término futura para el servicio extraordinario.",
        );
      }
      extraEndsAt = input.extraEndsAt;
    }

    const docks = await repo.listDocks();
    const requestingDock = docks.find((d) => d.id === requestingDockId);
    const targetDock = docks.find((d) => d.id !== requestingDockId);
    if (!requestingDock || !targetDock) {
      throw new DomainError(
        "INVALID_DOCK",
        "No se encontró el otro muelle para enviar la solicitud.",
      );
    }

    const activeOverrides = await repo.listActiveOverridesByDock(requestingDockId, now);
    const hasSuspension = activeOverrides.some((o) => o.type === "SUSPENSION");
    const hasExtra = activeOverrides.some((o) => o.type === "EXTRA_SERVICE");

    if (kind === "SUSPEND" && hasSuspension) {
      throw new DomainError("SERVICE_ALREADY_SUSPENDED", "El servicio ya se encuentra suspendido.");
    }
    if (kind === "RESUME" && !hasSuspension) {
      throw new DomainError(
        "SERVICE_NOT_SUSPENDED",
        "No hay una suspensión activa para solicitar reanudación.",
      );
    }
    if (kind === "EXTRA_OFF" && !hasExtra) {
      throw new DomainError(
        "EXTRA_SERVICE_NOT_ACTIVE",
        "No hay un servicio extraordinario activo para quitar.",
      );
    }

    return repo.createRequestInTx({
      kind,
      reason,
      extraEndsAt,
      requestingDockId,
      targetDockId: targetDock.id,
      requestedById: input.actorUserId,
      audit: {
        userId: input.actorUserId,
        action: "SERVICE_CHANGE_REQUESTED",
        entity: "dock_service_requests",
        details: {
          kind,
          reason,
          requestingDockId,
          targetDockId: targetDock.id,
          extraEndsAt: extraEndsAt ? extraEndsAt.toISOString() : null,
        },
      },
    });
  };
}
