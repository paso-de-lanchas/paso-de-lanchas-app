import { z } from "zod";

import { type Clock, systemClock } from "@/application/shared/ports";
import { DomainError } from "@/domain/shared/domain-error";

import { closeAnnouncementSchema } from "./announcement-input";
import type { AnnouncementActor, AnnouncementRecord, AnnouncementRepository } from "./ports";

const actorRoleSchema = z.enum(["ADMIN", "SUPERADMIN"]);

export interface CloseAnnouncementDeps {
  repo: AnnouncementRepository;
  clock?: Clock;
}

export function createCloseAnnouncement(deps: CloseAnnouncementDeps) {
  const clock = deps.clock ?? systemClock;

  return async function closeAnnouncement(
    actor: AnnouncementActor,
    rawInput: unknown,
  ): Promise<AnnouncementRecord> {
    const roleParsed = actorRoleSchema.safeParse(actor.actorRole);
    if (!roleParsed.success) {
      throw new DomainError("FORBIDDEN_ROLE", "Tu rol no tiene permiso para finalizar avisos.");
    }

    const parsed = closeAnnouncementSchema.safeParse(rawInput);
    if (!parsed.success) {
      const firstMessage =
        parsed.error.issues[0]?.message ?? "El identificador del aviso no es válido.";
      throw new DomainError("INVALID_ANNOUNCEMENT_ID", firstMessage);
    }

    const existing = await deps.repo.findById(parsed.data.announcementId);
    if (!existing) {
      throw new DomainError("ANNOUNCEMENT_NOT_FOUND", "El aviso seleccionado no existe.");
    }

    if (roleParsed.data !== "SUPERADMIN") {
      const isSameDock = actor.dockId !== null && existing.dockId === actor.dockId;
      const isAuthor = existing.createdById === actor.adminId;
      if (!isSameDock && !isAuthor) {
        throw new DomainError(
          "FORBIDDEN_ANNOUNCEMENT_CLOSE",
          "Solo puedes finalizar avisos de tu muelle o los que tú publicaste.",
        );
      }
    }

    const now = clock.now();
    if (existing.endsAt !== null && existing.endsAt.getTime() <= now.getTime()) {
      throw new DomainError(
        "ANNOUNCEMENT_ALREADY_ENDED",
        "Este aviso ya había finalizado anteriormente.",
      );
    }

    return deps.repo.closeEarly(parsed.data.announcementId, actor.adminId, now);
  };
}
