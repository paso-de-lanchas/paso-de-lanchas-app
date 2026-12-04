import type { FileStorage } from "@/application/files/file-storage";
import { DomainError } from "@/domain/shared/domain-error";
import { env } from "@/lib/env";

import { LocalFileStorage } from "./local-file-storage";
import { VercelBlobStorage } from "./vercel-blob-storage";

export function resolveFileStorage(config: {
  blobToken: string | undefined;
  nodeEnv: "development" | "test" | "production";
}): FileStorage {
  if (config.blobToken) {
    return new VercelBlobStorage(config.blobToken);
  }
  if (config.nodeEnv === "production") {
    throw new DomainError(
      "FILE_STORAGE_NOT_CONFIGURED",
      "No se configuró el almacenamiento privado de archivos (BLOB_READ_WRITE_TOKEN) en producción.",
    );
  }
  return new LocalFileStorage();
}

export function getFileStorage(): FileStorage {
  return resolveFileStorage({
    blobToken: env.BLOB_READ_WRITE_TOKEN,
    nodeEnv: env.NODE_ENV,
  });
}
