import { mkdtemp, rm } from "node:fs/promises";
import os from "node:os";
import path from "node:path";

import { afterEach, describe, expect, it } from "vitest";

import { uploadValidatedImage } from "@/application/files/file-storage";

import { resolveFileStorage } from "./file-storage-factory";
import { LocalFileStorage } from "./local-file-storage";
import { VercelBlobStorage } from "./vercel-blob-storage";

const PNG_BYTES = Uint8Array.from([
  0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00, 0x00, 0x00, 0x0d,
]);

let tempDir: string | null = null;

afterEach(async () => {
  if (tempDir) {
    await rm(tempDir, { recursive: true, force: true });
    tempDir = null;
  }
});

describe("LocalFileStorage y resolveFileStorage", () => {
  it("guarda, lee y elimina una imagen válida en la carpeta por tipo", async () => {
    tempDir = await mkdtemp(path.join(os.tmpdir(), "paso-uploads-"));
    const storage = new LocalFileStorage(tempDir);
    const file = new File([PNG_BYTES], "mi-credencial-personal.png", { type: "image/png" });

    const pathname = await uploadValidatedImage(storage, "credentials", file);
    expect(pathname).toMatch(/^credentials\/[0-9a-f-]+\.png$/);
    expect(pathname).not.toContain("mi-credencial-personal");

    const loaded = await storage.getBuffer(pathname);
    expect(loaded).not.toBeNull();
    expect(loaded?.contentType).toBe("image/png");
    expect(Uint8Array.from(loaded!.buffer)).toEqual(PNG_BYTES);

    await storage.delete(pathname);
    expect(await storage.getBuffer(pathname)).toBeNull();
  });

  it("devuelve null en rutas inexistentes o con path traversal sin tronar", async () => {
    tempDir = await mkdtemp(path.join(os.tmpdir(), "paso-uploads-"));
    const storage = new LocalFileStorage(tempDir);

    expect(await storage.getBuffer("credentials/no-existe.jpg")).toBeNull();
    expect(await storage.getBuffer("../package.json")).toBeNull();
  });

  it("falla con mensaje claro en producción sin BLOB_STORE_ID ni BLOB_READ_WRITE_TOKEN", () => {
    expect(() => resolveFileStorage({ blobToken: undefined, nodeEnv: "production" })).toThrow(
      /BLOB_STORE_ID o BLOB_READ_WRITE_TOKEN/,
    );
  });

  it("elige VercelBlobStorage con OIDC cuando Vercel solo creó BLOB_STORE_ID", () => {
    expect(
      resolveFileStorage({
        blobToken: undefined,
        blobStoreId: "store_test123",
        nodeEnv: "production",
      }),
    ).toBeInstanceOf(VercelBlobStorage);
  });

  it("elige VercelBlobStorage cuando hay token y LocalFileStorage en desarrollo sin token", () => {
    expect(
      resolveFileStorage({ blobToken: "vercel_blob_rw_test", nodeEnv: "production" }),
    ).toBeInstanceOf(VercelBlobStorage);
    expect(resolveFileStorage({ blobToken: undefined, nodeEnv: "development" })).toBeInstanceOf(
      LocalFileStorage,
    );
  });
});
