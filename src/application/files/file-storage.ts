import {
  type AllowedImageMime,
  type FileFolder,
  type ImageExtension,
  MAX_IMAGE_FILE_BYTES,
  validateImageBuffer,
} from "@/domain/files/image-validation";
import { DomainError } from "@/domain/shared/domain-error";

export interface PutFileInput {
  folder: FileFolder;
  buffer: Buffer;
  contentType: AllowedImageMime;
  extension: ImageExtension;
}

export interface StoredFileObject {
  buffer: Buffer;
  contentType: string;
}

/** Puerto de almacenamiento privado de archivos (Vercel Blob en producción, disco en local). */
export interface FileStorage {
  put(input: PutFileInput): Promise<{ pathname: string }>;
  getBuffer(pathname: string): Promise<StoredFileObject | null>;
  delete(pathname: string): Promise<void>;
}

/** Valida tamaño y firma binaria (magic bytes) y guarda la imagen en el almacenamiento privado. */
export async function uploadValidatedImage(
  storage: FileStorage,
  folder: FileFolder,
  file: File,
): Promise<string> {
  if (file.size === 0) {
    throw new DomainError("EMPTY_IMAGE_FILE", "Selecciona una imagen válida.");
  }
  if (file.size > MAX_IMAGE_FILE_BYTES) {
    throw new DomainError("IMAGE_TOO_LARGE", "La imagen no puede pesar más de 5 MB.");
  }

  const buffer = Buffer.from(await file.arrayBuffer());
  const validated = validateImageBuffer(buffer);
  const stored = await storage.put({
    folder,
    buffer,
    contentType: validated.mimeType,
    extension: validated.extension,
  });
  return stored.pathname;
}
