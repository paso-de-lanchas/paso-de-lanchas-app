import { describe, expect, it, vi } from "vitest";

import type { FileStorage } from "@/application/files/file-storage";
import type { DiscountRequest } from "@/domain/account/discount";
import { DomainError } from "@/domain/shared/domain-error";

import {
  createReplaceDiscountCredential,
  createWithdrawDiscountRequest,
  type ManagePendingDiscountRepository,
} from "./manage-pending-discount";

const REQUEST_ID = "550e8400-e29b-41d4-a716-446655440020";
const USER_ID = "550e8400-e29b-41d4-a716-446655440021";
const VALID_PNG = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00]);

function makePendingRequest(photoPath = "credentials/old.png"): DiscountRequest {
  return {
    id: REQUEST_ID,
    userId: USER_ID,
    discountType: "STUDENT",
    credentialPhotoPath: photoPath,
    status: "PENDING",
    reviewedById: null,
    reviewedAt: null,
    rejectionReason: null,
    validUntil: null,
    createdAt: new Date("2026-12-06T12:00:00Z"),
  };
}

function createFakeStorage(): FileStorage & {
  files: Map<string, Buffer>;
  deleted: string[];
} {
  const files = new Map<string, Buffer>();
  const deleted: string[] = [];
  let seq = 0;
  return {
    files,
    deleted,
    async put(input) {
      seq += 1;
      const pathname = `${input.folder}/cred-${seq}${input.extension}`;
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

describe("manage pending discount use cases", () => {
  it("reemplaza la credencial de una solicitud pendiente y borra el archivo anterior", async () => {
    const storage = createFakeStorage();
    storage.files.set("credentials/old.png", Buffer.from(VALID_PNG));

    const repo: ManagePendingDiscountRepository = {
      findPendingByIdAndOwner: vi.fn(async () => makePendingRequest("credentials/old.png")),
      replacePendingCredential: vi.fn(async ({ newCredentialPhotoPath }) => ({
        previousPhotoPath: "credentials/old.png",
        updated: makePendingRequest(newCredentialPhotoPath),
      })),
      withdrawPending: vi.fn(),
    };

    const replace = createReplaceDiscountCredential({ repo, storage });
    const file = new File([VALID_PNG], "nueva.png", { type: "image/png" });
    const updated = await replace({ requestId: REQUEST_ID, userId: USER_ID, file });

    expect(updated.credentialPhotoPath).toBe("credentials/cred-1.png");
    expect(storage.deleted).toContain("credentials/old.png");
  });

  it("limpia el archivo recién subido si un admin revisó la solicitud en paralelo", async () => {
    const storage = createFakeStorage();
    const repo: ManagePendingDiscountRepository = {
      findPendingByIdAndOwner: vi.fn(async () => makePendingRequest("credentials/old.png")),
      replacePendingCredential: vi.fn(async () => {
        throw new DomainError("DISCOUNT_NOT_PENDING", "Ya fue revisada.");
      }),
      withdrawPending: vi.fn(),
    };

    const replace = createReplaceDiscountCredential({ repo, storage });
    const file = new File([VALID_PNG], "nueva.png", { type: "image/png" });

    await expect(replace({ requestId: REQUEST_ID, userId: USER_ID, file })).rejects.toThrow(
      DomainError,
    );
    expect(storage.deleted).toContain("credentials/cred-1.png");
  });

  it("retira una solicitud pendiente y borra su credencial del almacenamiento", async () => {
    const storage = createFakeStorage();
    storage.files.set("credentials/old.png", Buffer.from(VALID_PNG));

    const repo: ManagePendingDiscountRepository = {
      findPendingByIdAndOwner: vi.fn(),
      replacePendingCredential: vi.fn(),
      withdrawPending: vi.fn(async () => ({ removedPhotoPath: "credentials/old.png" })),
    };

    const withdraw = createWithdrawDiscountRequest({ repo, storage });
    await withdraw({ requestId: REQUEST_ID, userId: USER_ID });

    expect(repo.withdrawPending).toHaveBeenCalledWith({ requestId: REQUEST_ID, userId: USER_ID });
    expect(storage.deleted).toContain("credentials/old.png");
  });
});
