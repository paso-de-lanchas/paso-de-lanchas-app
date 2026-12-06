import { randomUUID } from "node:crypto";

import { del, get, put } from "@vercel/blob";

import type { FileStorage, PutFileInput, StoredFileObject } from "@/application/files/file-storage";
import { isSafeStoragePathname, mimeFromExtension } from "@/domain/files/image-validation";

async function streamToBuffer(stream: ReadableStream<Uint8Array>): Promise<Buffer> {
  const reader = stream.getReader();
  const chunks: Uint8Array[] = [];
  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    if (value) chunks.push(value);
  }
  return Buffer.concat(chunks);
}

/**
 * Adaptador de almacenamiento privado sobre @vercel/blob (access: "private").
 * Usa nombres aleatorios (UUID) por carpeta (credentials/, vehicles/, profiles/), sin datos personales.
 */
export class VercelBlobStorage implements FileStorage {
  /**
   * @param token BLOB_READ_WRITE_TOKEN. Sin él, @vercel/blob usa OIDC con BLOB_STORE_ID (la forma
   * en que Vercel conecta ahora los Blob Stores).
   */
  constructor(private readonly token?: string) {}

  private get auth(): { token?: string } {
    return this.token ? { token: this.token } : {};
  }

  async put(input: PutFileInput): Promise<{ pathname: string }> {
    const pathname = `${input.folder}/${randomUUID()}${input.extension}`;
    const result = await put(pathname, input.buffer, {
      access: "private",
      contentType: input.contentType,
      addRandomSuffix: false,
      ...this.auth,
    });
    return { pathname: result.pathname };
  }

  async getBuffer(pathname: string): Promise<StoredFileObject | null> {
    if (!isSafeStoragePathname(pathname)) return null;
    try {
      const result = await get(pathname, {
        access: "private",
        ...this.auth,
      });
      if (!result || result.statusCode !== 200 || !result.stream) return null;
      const buffer = await streamToBuffer(result.stream);
      return {
        buffer,
        contentType: result.blob.contentType || mimeFromExtension(pathname),
      };
    } catch {
      return null;
    }
  }

  async delete(pathname: string): Promise<void> {
    if (!isSafeStoragePathname(pathname)) return;
    try {
      await del(pathname, this.auth);
    } catch {
      // Si ya no existe en el Blob Store, continuamos sin error.
    }
  }
}
