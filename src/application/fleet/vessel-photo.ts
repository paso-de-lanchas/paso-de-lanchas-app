import { type FileStorage, uploadValidatedImage } from "@/application/files/file-storage";
import { isSafeStoragePathname } from "@/domain/files/image-validation";
import { DomainError } from "@/domain/shared/domain-error";
import { uuidSchema } from "@/domain/shared/validators";

export interface VesselPhotoRecord {
  id: string;
  code: string;
  name: string;
  photoUrl: string | null;
}

export interface VesselPhotoRepository {
  findById(vesselId: string): Promise<VesselPhotoRecord | null>;
  updatePhotoWithAudit(params: {
    vesselId: string;
    photoUrl: string | null;
    actorUserId: string;
    action: "VESSEL_PHOTO_UPDATED" | "VESSEL_PHOTO_REMOVED";
    details: Record<string, unknown>;
  }): Promise<void>;
}

export function createUploadVesselPhoto(deps: {
  repo: VesselPhotoRepository;
  storage: FileStorage;
}) {
  return async function uploadVesselPhoto(input: {
    vesselId: string;
    file: File;
    actorUserId: string;
  }): Promise<{ pathname: string }> {
    const parsedId = uuidSchema("El identificador de la embarcación no es válido.").safeParse(
      input.vesselId,
    );
    if (!parsedId.success) {
      throw new DomainError(
        "INVALID_VESSEL_ID",
        parsedId.error.issues[0]?.message ?? "El identificador de la embarcación no es válido.",
      );
    }

    const existing = await deps.repo.findById(parsedId.data);
    if (!existing) {
      throw new DomainError("VESSEL_NOT_FOUND", "La embarcación no existe.");
    }

    const uploadedPathname = await uploadValidatedImage(deps.storage, "vessels", input.file);

    try {
      await deps.repo.updatePhotoWithAudit({
        vesselId: existing.id,
        photoUrl: uploadedPathname,
        actorUserId: input.actorUserId,
        action: "VESSEL_PHOTO_UPDATED",
        details: {
          code: existing.code,
          name: existing.name,
          hadPreviousPhoto: Boolean(existing.photoUrl),
        },
      });
    } catch (error) {
      await deps.storage.delete(uploadedPathname);
      throw error;
    }

    if (
      existing.photoUrl &&
      existing.photoUrl !== uploadedPathname &&
      isSafeStoragePathname(existing.photoUrl)
    ) {
      await deps.storage.delete(existing.photoUrl);
    }

    return { pathname: uploadedPathname };
  };
}

export function createRemoveVesselPhoto(deps: {
  repo: VesselPhotoRepository;
  storage: FileStorage;
}) {
  return async function removeVesselPhoto(input: {
    vesselId: string;
    actorUserId: string;
  }): Promise<void> {
    const parsedId = uuidSchema("El identificador de la embarcación no es válido.").safeParse(
      input.vesselId,
    );
    if (!parsedId.success) {
      throw new DomainError(
        "INVALID_VESSEL_ID",
        parsedId.error.issues[0]?.message ?? "El identificador de la embarcación no es válido.",
      );
    }

    const existing = await deps.repo.findById(parsedId.data);
    if (!existing) {
      throw new DomainError("VESSEL_NOT_FOUND", "La embarcación no existe.");
    }

    await deps.repo.updatePhotoWithAudit({
      vesselId: existing.id,
      photoUrl: null,
      actorUserId: input.actorUserId,
      action: "VESSEL_PHOTO_REMOVED",
      details: {
        code: existing.code,
        name: existing.name,
      },
    });

    if (existing.photoUrl && isSafeStoragePathname(existing.photoUrl)) {
      await deps.storage.delete(existing.photoUrl);
    }
  };
}
