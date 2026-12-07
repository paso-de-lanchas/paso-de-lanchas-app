import { type FileStorage, uploadValidatedImage } from "@/application/files/file-storage";
import { isSafeStoragePathname } from "@/domain/files/image-validation";
import { DomainError } from "@/domain/shared/domain-error";
import { uuidSchema } from "@/domain/shared/validators";

export interface DriverPhotoRecord {
  id: string;
  fullName: string;
  role: string;
  deletedAt: Date | null;
  photoUrl: string | null;
}

export interface DriverPhotoRepository {
  findById(driverId: string): Promise<DriverPhotoRecord | null>;
  updatePhotoWithAudit(params: {
    driverId: string;
    photoUrl: string | null;
    actorUserId: string;
    action: "DRIVER_PHOTO_UPDATED" | "DRIVER_PHOTO_REMOVED";
    details: Record<string, unknown>;
  }): Promise<void>;
}

function assertActiveDriver(record: DriverPhotoRecord | null): DriverPhotoRecord {
  if (!record || record.deletedAt !== null) {
    throw new DomainError("DRIVER_NOT_FOUND", "El chofer no existe.");
  }
  if (record.role !== "DRIVER") {
    throw new DomainError("USER_NOT_DRIVER", "El usuario seleccionado no tiene el rol de chofer.");
  }
  return record;
}

export function createUploadDriverPhoto(deps: {
  repo: DriverPhotoRepository;
  storage: FileStorage;
}) {
  return async function uploadDriverPhoto(input: {
    driverId: string;
    file: File;
    actorUserId: string;
  }): Promise<{ pathname: string }> {
    const parsedId = uuidSchema("El identificador del chofer no es válido.").safeParse(
      input.driverId,
    );
    if (!parsedId.success) {
      throw new DomainError(
        "INVALID_DRIVER_ID",
        parsedId.error.issues[0]?.message ?? "El identificador del chofer no es válido.",
      );
    }

    const existing = assertActiveDriver(await deps.repo.findById(parsedId.data));
    const uploadedPathname = await uploadValidatedImage(deps.storage, "profiles", input.file);

    try {
      await deps.repo.updatePhotoWithAudit({
        driverId: existing.id,
        photoUrl: uploadedPathname,
        actorUserId: input.actorUserId,
        action: "DRIVER_PHOTO_UPDATED",
        details: {
          name: existing.fullName,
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

export function createRemoveDriverPhoto(deps: {
  repo: DriverPhotoRepository;
  storage: FileStorage;
}) {
  return async function removeDriverPhoto(input: {
    driverId: string;
    actorUserId: string;
  }): Promise<void> {
    const parsedId = uuidSchema("El identificador del chofer no es válido.").safeParse(
      input.driverId,
    );
    if (!parsedId.success) {
      throw new DomainError(
        "INVALID_DRIVER_ID",
        parsedId.error.issues[0]?.message ?? "El identificador del chofer no es válido.",
      );
    }

    const existing = assertActiveDriver(await deps.repo.findById(parsedId.data));

    await deps.repo.updatePhotoWithAudit({
      driverId: existing.id,
      photoUrl: null,
      actorUserId: input.actorUserId,
      action: "DRIVER_PHOTO_REMOVED",
      details: {
        name: existing.fullName,
      },
    });

    if (existing.photoUrl && isSafeStoragePathname(existing.photoUrl)) {
      await deps.storage.delete(existing.photoUrl);
    }
  };
}
