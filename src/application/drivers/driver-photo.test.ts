import { describe, expect, it, vi } from "vitest";

import type { FileStorage } from "@/application/files/file-storage";
import { DomainError } from "@/domain/shared/domain-error";

import {
  createRemoveDriverPhoto,
  createUploadDriverPhoto,
  type DriverPhotoRepository,
} from "./driver-photo";

const DRIVER_ID = "550e8400-e29b-41d4-a716-446655440010";
const ACTOR_ID = "550e8400-e29b-41d4-a716-446655440099";
const VALID_JPEG_BYTES = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10]);

function createFakeStorage(): FileStorage & {
  files: Map<string, Buffer>;
  deleted: string[];
} {
  const files = new Map<string, Buffer>();
  const deleted: string[] = [];
  let counter = 0;
  return {
    files,
    deleted,
    async put(input) {
      counter += 1;
      const pathname = `${input.folder}/driver-${counter}${input.extension}`;
      files.set(pathname, input.buffer);
      return { pathname };
    },
    async getBuffer(pathname) {
      const buffer = files.get(pathname);
      return buffer ? { buffer, contentType: "image/jpeg" } : null;
    },
    async delete(pathname) {
      deleted.push(pathname);
      files.delete(pathname);
    },
  };
}

describe("driver photo use cases", () => {
  it("sube foto del chofer, registra bitácora y elimina la anterior si era del almacenamiento", async () => {
    const storage = createFakeStorage();
    storage.files.set("profiles/prev.jpg", Buffer.from(VALID_JPEG_BYTES));

    const updatePhotoWithAudit = vi.fn(async () => {});
    const repo: DriverPhotoRepository = {
      findById: vi.fn(async () => ({
        id: DRIVER_ID,
        fullName: "Carlos Rivera",
        role: "DRIVER",
        deletedAt: null,
        photoUrl: "profiles/prev.jpg",
      })),
      updatePhotoWithAudit,
    };

    const upload = createUploadDriverPhoto({ repo, storage });
    const file = new File([VALID_JPEG_BYTES], "carlos.jpg", { type: "image/jpeg" });
    const result = await upload({ driverId: DRIVER_ID, file, actorUserId: ACTOR_ID });

    expect(result.pathname).toBe("profiles/driver-1.jpg");
    expect(updatePhotoWithAudit).toHaveBeenCalledWith(
      expect.objectContaining({
        driverId: DRIVER_ID,
        photoUrl: "profiles/driver-1.jpg",
        action: "DRIVER_PHOTO_UPDATED",
      }),
    );
    expect(storage.deleted).toContain("profiles/prev.jpg");
  });

  it("rechaza subir foto si el usuario no es chofer", async () => {
    const storage = createFakeStorage();
    const repo: DriverPhotoRepository = {
      findById: vi.fn(async () => ({
        id: DRIVER_ID,
        fullName: "Admin Uno",
        role: "ADMIN",
        deletedAt: null,
        photoUrl: null,
      })),
      updatePhotoWithAudit: vi.fn(async () => {}),
    };

    const upload = createUploadDriverPhoto({ repo, storage });
    const file = new File([VALID_JPEG_BYTES], "admin.jpg", { type: "image/jpeg" });

    await expect(upload({ driverId: DRIVER_ID, file, actorUserId: ACTOR_ID })).rejects.toThrow(
      DomainError,
    );
  });

  it("quita la foto del chofer y no intenta borrar URLs externas antiguas del storage", async () => {
    const storage = createFakeStorage();
    const updatePhotoWithAudit = vi.fn(async () => {});
    const repo: DriverPhotoRepository = {
      findById: vi.fn(async () => ({
        id: DRIVER_ID,
        fullName: "Carlos Rivera",
        role: "DRIVER",
        deletedAt: null,
        photoUrl: "https://ejemplo.test/foto-antigua.jpg",
      })),
      updatePhotoWithAudit,
    };

    const remove = createRemoveDriverPhoto({ repo, storage });
    await remove({ driverId: DRIVER_ID, actorUserId: ACTOR_ID });

    expect(updatePhotoWithAudit).toHaveBeenCalledWith(
      expect.objectContaining({
        driverId: DRIVER_ID,
        photoUrl: null,
        action: "DRIVER_PHOTO_REMOVED",
      }),
    );
    expect(storage.deleted).toHaveLength(0);
  });
});
