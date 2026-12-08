import type { Clock } from "@/application/shared/ports";
import { DomainError } from "@/domain/shared/domain-error";
import { shortTextSchema, uuidSchema } from "@/domain/shared/validators";

import type { DockServiceRequestRecord, ServiceRequestRepository } from "./ports";

const rejectReasonSchema = shortTextSchema({
  min: 1,
  max: 300,
  requiredMessage: "Indica el motivo para rechazar la solicitud.",
  tooLongMessage: "El motivo no puede exceder 300 caracteres.",
});

export interface RespondServiceChangeRequestInput {
  requestId: string;
  accept: boolean;
  responseReason?: string | null;
  actorUserId: string;
  actorDockId: string | null;
}

export interface RespondServiceChangeRequestResult {
  request: DockServiceRequestRecord;
  appliedDockIds: string[];
}

export function createRespondServiceChangeRequest(repo: ServiceRequestRepository, clock: Clock) {
  return async function respondServiceChangeRequest(
    input: RespondServiceChangeRequestInput,
  ): Promise<RespondServiceChangeRequestResult> {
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
        "Debes tener un muelle asignado para responder solicitudes.",
      );
    }

    const requestId = requestParsed.data;
    const actorDockId = dockParsed.data;

    let responseReason: string | null = null;
    if (!input.accept) {
      const reasonParsed = rejectReasonSchema.safeParse(input.responseReason ?? "");
      if (!reasonParsed.success) {
        throw new DomainError(
          "RESPONSE_REASON_REQUIRED",
          reasonParsed.error.issues[0]?.message ?? "Indica el motivo para rechazar la solicitud.",
        );
      }
      responseReason = reasonParsed.data;
    } else if (input.responseReason && input.responseReason.trim().length > 0) {
      const optionalParsed = rejectReasonSchema.safeParse(input.responseReason);
      if (!optionalParsed.success) {
        throw new DomainError(
          "INVALID_RESPONSE_REASON",
          optionalParsed.error.issues[0]?.message ?? "El motivo de respuesta no es válido.",
        );
      }
      responseReason = optionalParsed.data;
    }

    const now = clock.now();
    return repo.respondRequestInTx({
      requestId,
      targetDockId: actorDockId,
      accept: input.accept,
      responseReason,
      respondedById: input.actorUserId,
      respondedAt: now,
      audit: {
        userId: input.actorUserId,
        action: input.accept ? "SERVICE_CHANGE_ACCEPTED" : "SERVICE_CHANGE_REJECTED",
        entity: "dock_service_requests",
        entityId: requestId,
        details: {
          accept: input.accept,
          targetDockId: actorDockId,
          reason: responseReason,
          respondedAt: now.toISOString(),
        },
      },
    });
  };
}
