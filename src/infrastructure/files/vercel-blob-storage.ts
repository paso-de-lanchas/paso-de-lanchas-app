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
  constructor(private readonly token: string) {}

  async put(input: PutFileInput): Promise<{ pathname: string }> {
    const pathname = `${input.folder}/${randomUUID()}${input.extension}`;
    const result = await put(pathname, input.buffer, {
      access: "private",
      contentType: input.contentType,
      addRandomSuffix: false,
      token: this.token,
    });
    return { pathname: result.pathname };
  }

  async getBuffer(pathname: string): Promise<StoredFileObject | null> {
    if (!isSafeStoragePathname(pathname)) return null;
    try {
      const result = await get(pathname, {
        access: "private",
        token: this.token,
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
      await del(pathname, { token: this.token });
    } catch {
      // Si ya no existe en el Blob Store, continuamos sin error.
    }
  }
}
