import type { Clock } from "@/application/shared/ports";
import { DomainError } from "@/domain/shared/domain-error";
import { uuidSchema } from "@/domain/shared/validators";

import type { DockServiceRequestRecord, ServiceRequestRepository } from "./ports";

export interface CancelServiceChangeRequestInput {
  requestId: string;
  actorUserId: string;
  actorDockId: string | null;
}

export function createCancelServiceChangeRequest(repo: ServiceRequestRepository, clock: Clock) {
  return async function cancelServiceChangeRequest(
    input: CancelServiceChangeRequestInput,
  ): Promise<DockServiceRequestRecord> {
    const requestParsed = uuidSchema("Identificador de solicitud no válido.").safeParse(
      input.requestId,
    );
    if (!requestParsed.success) {
      throw new DomainError("INVALID_SERVICE_REQUEST_ID", "Identificador de solicitud no válido.");
    }
    const dockParsed = uuidSchema("Debes tener un muelle asignado.").safeParse(
      input.actorDockId ?? "",
    );
    if (!dockParsed.success) {
      throw new DomainError(
        "DOCK_ACCESS_DENIED",
        "Debes tener un muelle asignado para retirar una solicitud.",
      );
    }

    const requestId = requestParsed.data;
    const actorDockId = dockParsed.data;

    const existing = await repo.findRequestById(requestId);
    if (!existing) {
      throw new DomainError(
        "SERVICE_REQUEST_NOT_FOUND",
        "No se encontró la solicitud de servicio.",
      );
    }
    if (existing.requestingDockId !== actorDockId) {
      throw new DomainError(
        "DOCK_ACCESS_DENIED",
        "Solo el muelle que envió la solicitud puede retirarla.",
      );
    }
    if (existing.status !== "PENDING") {
      throw new DomainError(
        "SERVICE_REQUEST_NOT_PENDING",
        "La solicitud ya fue respondida o retirada.",
      );
    }

    const now = clock.now();
    return repo.cancelRequestInTx({
      requestId,
      requestingDockId: actorDockId,
      respondedById: input.actorUserId,
      respondedAt: now,
      audit: {
        userId: input.actorUserId,
        action: "SERVICE_CHANGE_REQUEST_CANCELLED",
        entity: "dock_service_requests",
        entityId: requestId,
        details: {
          kind: existing.kind,
          requestingDockId: existing.requestingDockId,
          targetDockId: existing.targetDockId,
          cancelledAt: now.toISOString(),
        },
      },
    });
  };
}
