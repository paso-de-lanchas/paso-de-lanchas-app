import type { FileStorage } from "@/application/files/file-storage";
import { DomainError } from "@/domain/shared/domain-error";
import { env } from "@/lib/env";

import { LocalFileStorage } from "./local-file-storage";
import { VercelBlobStorage } from "./vercel-blob-storage";

export function resolveFileStorage(config: {
  blobToken: string | undefined;
  blobStoreId?: string | undefined;
  nodeEnv: "development" | "test" | "production";
}): FileStorage {
  if (config.blobToken) {
    return new VercelBlobStorage(config.blobToken);
  }
  // Al conectar un Blob Store, Vercel ahora crea BLOB_STORE_ID y @vercel/blob se autentica con el
  // token OIDC del despliegue (VERCEL_OIDC_TOKEN), sin BLOB_READ_WRITE_TOKEN.
  if (config.blobStoreId) {
    return new VercelBlobStorage();
  }
  if (config.nodeEnv === "production") {
    throw new DomainError(
      "FILE_STORAGE_NOT_CONFIGURED",
      "No se configuró el almacenamiento privado de archivos (BLOB_STORE_ID o BLOB_READ_WRITE_TOKEN) en producción.",
    );
  }
  return new LocalFileStorage();
}

export function getFileStorage(): FileStorage {
  return resolveFileStorage({
    blobToken: env.BLOB_READ_WRITE_TOKEN,
    blobStoreId: env.BLOB_STORE_ID,
    nodeEnv: env.NODE_ENV,
  });
}
