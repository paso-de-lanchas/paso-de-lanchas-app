import { type FileStorage, uploadValidatedImage } from "@/application/files/file-storage";
import type { DiscountRequest } from "@/domain/account/discount";
import { isSafeStoragePathname } from "@/domain/files/image-validation";
import { DomainError } from "@/domain/shared/domain-error";
import { uuidSchema } from "@/domain/shared/validators";

export interface ManagePendingDiscountRepository {
  findPendingByIdAndOwner(requestId: string, userId: string): Promise<DiscountRequest | null>;
  replacePendingCredential(params: {
    requestId: string;
    userId: string;
    newCredentialPhotoPath: string;
  }): Promise<{ previousPhotoPath: string; updated: DiscountRequest }>;
  withdrawPending(params: {
    requestId: string;
    userId: string;
  }): Promise<{ removedPhotoPath: string }>;
}

/**
 * Reemplaza la fotografía de credencial de una solicitud de descuento PENDING del pasajero.
 * Si un administrador la revisó en paralelo, falla sin dejar archivos huérfanos.
 */
export function createReplaceDiscountCredential(deps: {
  repo: ManagePendingDiscountRepository;
  storage: FileStorage;
}) {
  return async function replaceDiscountCredential(input: {
    requestId: string;
    userId: string;
    file: File;
  }): Promise<DiscountRequest> {
    const parsedId = uuidSchema("El identificador de la solicitud no es válido.").safeParse(
      input.requestId,
    );
    if (!parsedId.success) {
      throw new DomainError(
        "INVALID_DISCOUNT_REQUEST_ID",
        parsedId.error.issues[0]?.message ?? "El identificador de la solicitud no es válido.",
      );
    }

    const existing = await deps.repo.findPendingByIdAndOwner(parsedId.data, input.userId);
    if (!existing) {
      throw new DomainError(
        "DISCOUNT_NOT_PENDING",
        "Tu solicitud ya fue revisada o no existe, por lo que no se puede modificar.",
      );
    }

    const newPhotoPath = await uploadValidatedImage(deps.storage, "credentials", input.file);

    try {
      const { previousPhotoPath, updated } = await deps.repo.replacePendingCredential({
        requestId: parsedId.data,
        userId: input.userId,
        newCredentialPhotoPath: newPhotoPath,
      });

      if (
        previousPhotoPath &&
        previousPhotoPath !== newPhotoPath &&
        isSafeStoragePathname(previousPhotoPath)
      ) {
        await deps.storage.delete(previousPhotoPath);
      }

      return updated;
    } catch (error) {
      await deps.storage.delete(newPhotoPath);
      throw error;
    }
  };
}

/**
 * Retira una solicitud de descuento PENDING del pasajero y elimina su credencial del almacenamiento.
 * Protegido contra concurrencia: solo elimina si sigue en estado PENDING.
 */
export function createWithdrawDiscountRequest(deps: {
  repo: ManagePendingDiscountRepository;
  storage: FileStorage;
}) {
  return async function withdrawDiscountRequest(input: {
    requestId: string;
    userId: string;
  }): Promise<void> {
    const parsedId = uuidSchema("El identificador de la solicitud no es válido.").safeParse(
      input.requestId,
    );
    if (!parsedId.success) {
      throw new DomainError(
        "INVALID_DISCOUNT_REQUEST_ID",
        parsedId.error.issues[0]?.message ?? "El identificador de la solicitud no es válido.",
      );
    }

    const { removedPhotoPath } = await deps.repo.withdrawPending({
      requestId: parsedId.data,
      userId: input.userId,
    });

    if (removedPhotoPath && isSafeStoragePathname(removedPhotoPath)) {
      await deps.storage.delete(removedPhotoPath);
    }
  };
}
