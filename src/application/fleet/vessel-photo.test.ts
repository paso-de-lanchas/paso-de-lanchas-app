import { describe, expect, it, vi } from "vitest";

import type { FileStorage } from "@/application/files/file-storage";
import { DomainError } from "@/domain/shared/domain-error";

import {
  createRemoveVesselPhoto,
  createUploadVesselPhoto,
  type VesselPhotoRepository,
} from "./vessel-photo";

const VESSEL_ID = "550e8400-e29b-41d4-a716-446655440001";
const ACTOR_ID = "550e8400-e29b-41d4-a716-446655440099";

// Firma mínima de un PNG real (8 bytes de magic bytes).
const VALID_PNG_BYTES = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00]);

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
      const pathname = `${input.folder}/img-${counter}${input.extension}`;
      files.set(pathname, input.buffer);
      return { pathname };
    },
    async getBuffer(pathname) {
      const buffer = files.get(pathname);
      return buffer ? { buffer, contentType: "image/png" } : null;
    },
    async delete(pathname) {
      deleted.push(pathname);
      files.delete(pathname);
    },
  };
}

describe("vessel photo use cases", () => {
  it("sube una imagen válida, guarda la clave con bitácora y borra el archivo anterior", async () => {
    const storage = createFakeStorage();
    storage.files.set("vessels/old.png", Buffer.from(VALID_PNG_BYTES));

    const updatePhotoWithAudit = vi.fn(async () => {});
    const repo: VesselPhotoRepository = {
      findById: vi.fn(async () => ({
        id: VESSEL_ID,
        code: "L-01",
        name: "Lancha 01",
        photoUrl: "vessels/old.png",
      })),
      updatePhotoWithAudit,
    };

    const upload = createUploadVesselPhoto({ repo, storage });
    const file = new File([VALID_PNG_BYTES], "lancha.png", { type: "image/png" });
    const result = await upload({ vesselId: VESSEL_ID, file, actorUserId: ACTOR_ID });

    expect(result.pathname).toBe("vessels/img-1.png");
    expect(updatePhotoWithAudit).toHaveBeenCalledWith(
      expect.objectContaining({
        vesselId: VESSEL_ID,
        photoUrl: "vessels/img-1.png",
        actorUserId: ACTOR_ID,
        action: "VESSEL_PHOTO_UPDATED",
      }),
    );
    expect(storage.deleted).toContain("vessels/old.png");
  });

  it("rechaza archivos que no tienen magic bytes de imagen válida", async () => {
    const storage = createFakeStorage();
    const repo: VesselPhotoRepository = {
      findById: vi.fn(async () => ({
        id: VESSEL_ID,
        code: "L-01",
        name: "Lancha 01",
        photoUrl: null,
      })),
      updatePhotoWithAudit: vi.fn(async () => {}),
    };

    const upload = createUploadVesselPhoto({ repo, storage });
    const fakeFile = new File(["no-soy-imagen"], "fake.png", { type: "image/png" });

    await expect(
      upload({ vesselId: VESSEL_ID, file: fakeFile, actorUserId: ACTOR_ID }),
    ).rejects.toThrow(DomainError);
    expect(repo.updatePhotoWithAudit).not.toHaveBeenCalled();
  });

  it("elimina la foto y borra el archivo privado al quitarla", async () => {
    const storage = createFakeStorage();
    storage.files.set("vessels/current.jpg", Buffer.from(VALID_PNG_BYTES));

    const updatePhotoWithAudit = vi.fn(async () => {});
    const repo: VesselPhotoRepository = {
      findById: vi.fn(async () => ({
        id: VESSEL_ID,
        code: "L-01",
        name: "Lancha 01",
        photoUrl: "vessels/current.jpg",
      })),
      updatePhotoWithAudit,
    };

    const remove = createRemoveVesselPhoto({ repo, storage });
    await remove({ vesselId: VESSEL_ID, actorUserId: ACTOR_ID });

    expect(updatePhotoWithAudit).toHaveBeenCalledWith(
      expect.objectContaining({
        vesselId: VESSEL_ID,
        photoUrl: null,
        action: "VESSEL_PHOTO_REMOVED",
      }),
    );
    expect(storage.deleted).toContain("vessels/current.jpg");
  });
});
