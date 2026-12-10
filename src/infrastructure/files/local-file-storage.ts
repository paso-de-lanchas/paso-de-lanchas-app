import { randomUUID } from "node:crypto";
import { mkdir, readFile, unlink, writeFile } from "node:fs/promises";
import path from "node:path";

import type { FileStorage, PutFileInput, StoredFileObject } from "@/application/files/file-storage";
import { isSafeStoragePathname, mimeFromExtension } from "@/domain/files/image-validation";
import { DomainError } from "@/domain/shared/domain-error";

/**
 * Adaptador local en disco (`uploads/`, ignorada por git) SOLO para desarrollo y pruebas.
 * Nunca se usa en producción.
 */
export class LocalFileStorage implements FileStorage {
  private readonly rootDir: string;

  constructor(rootDir: string = path.resolve(process.cwd(), "uploads")) {
    this.rootDir = path.resolve(rootDir);
  }

  private resolveSafePath(pathname: string): string {
    if (!isSafeStoragePathname(pathname)) {
      throw new DomainError("INVALID_FILE_PATH", "Ruta de archivo no permitida.");
    }
    const resolved = path.resolve(this.rootDir, pathname);
    if (!resolved.startsWith(`${this.rootDir}${path.sep}`)) {
      throw new DomainError("INVALID_FILE_PATH", "Ruta de archivo no permitida.");
    }
    return resolved;
  }

  async put(input: PutFileInput): Promise<{ pathname: string }> {
    const pathname = `${input.folder}/${randomUUID()}${input.extension}`;
    const fullPath = this.resolveSafePath(pathname);
    await mkdir(path.dirname(fullPath), { recursive: true });
    await writeFile(fullPath, input.buffer);
    return { pathname };
  }

  async getBuffer(pathname: string): Promise<StoredFileObject | null> {
    if (!isSafeStoragePathname(pathname)) return null;
    try {
      const fullPath = this.resolveSafePath(pathname);
      const buffer = await readFile(fullPath);
      return {
        buffer,
        contentType: mimeFromExtension(fullPath),
      };
    } catch {
      return null;
    }
  }

  async delete(pathname: string): Promise<void> {
    if (!isSafeStoragePathname(pathname)) return;
    try {
      const fullPath = this.resolveSafePath(pathname);
      await unlink(fullPath);
    } catch {
      // Si el archivo ya no existe en disco, continuamos sin error.
    }
  }
}
