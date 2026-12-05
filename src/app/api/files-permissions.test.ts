import { beforeEach, describe, expect, it, vi } from "vitest";

const {
  mockRequireApiRole,
  mockFindDiscountById,
  mockReadPrivateCredentialFile,
  mockVehicleFindFirst,
  mockUserFindFirst,
  mockGetBuffer,
} = vi.hoisted(() => ({
  mockRequireApiRole: vi.fn(),
  mockFindDiscountById: vi.fn(),
  mockReadPrivateCredentialFile: vi.fn(),
  mockVehicleFindFirst: vi.fn(),
  mockUserFindFirst: vi.fn(),
  mockGetBuffer: vi.fn(),
}));

vi.mock("@/lib/auth/require-role", () => ({
  requireApiRole: mockRequireApiRole,
}));

vi.mock("@/infrastructure/account/prisma-discount-repository", () => ({
  PrismaDiscountRepository: class {
    findById = mockFindDiscountById;
  },
  readPrivateCredentialFile: mockReadPrivateCredentialFile,
}));

vi.mock("@/infrastructure/db/prisma", () => ({
  prisma: {
    vehicle: { findFirst: mockVehicleFindFirst },
    user: { findFirst: mockUserFindFirst },
  },
}));

vi.mock("@/infrastructure/files/file-storage-factory", () => ({
  getFileStorage: () => ({
    getBuffer: mockGetBuffer,
  }),
}));

import { GET as getCredential } from "./admin/descuentos/[id]/credencial/route";
import { GET as getProfilePhoto } from "./pasajero/perfil/foto/route";
import { GET as getVehiclePhoto } from "./vehiculos/[id]/foto/route";

const VALID_ID = "550e8400-e29b-41d4-a716-446655440000";

beforeEach(() => {
  vi.clearAllMocks();
});

describe("permisos de rutas privadas de archivos", () => {
  it("impide que otro pasajero vea la credencial de descuento ajena (403)", async () => {
    mockRequireApiRole.mockResolvedValueOnce({
      ok: true,
      user: { id: "otro-pasajero", role: "PASSENGER" },
    });
    mockFindDiscountById.mockResolvedValueOnce({
      id: VALID_ID,
      userId: "dueno-pasajero",
      credentialPhotoPath: "credentials/foto.jpg",
    });

    const response = await getCredential(new Request("http://localhost/test"), {
      params: Promise.resolve({ id: VALID_ID }),
    });

    expect(response.status).toBe(403);
    expect(mockReadPrivateCredentialFile).not.toHaveBeenCalled();
  });

  it("permite al propio pasajero y al administrador ver la credencial con Cache-Control private, no-store", async () => {
    mockRequireApiRole.mockResolvedValueOnce({
      ok: true,
      user: { id: "dueno-pasajero", role: "PASSENGER" },
    });
    mockFindDiscountById.mockResolvedValueOnce({
      id: VALID_ID,
      userId: "dueno-pasajero",
      credentialPhotoPath: "credentials/foto.jpg",
    });
    mockReadPrivateCredentialFile.mockResolvedValueOnce({
      buffer: Buffer.from([0xff, 0xd8, 0xff]),
      contentType: "image/jpeg",
    });

    const response = await getCredential(new Request("http://localhost/test"), {
      params: Promise.resolve({ id: VALID_ID }),
    });

    expect(response.status).toBe(200);
    expect(response.headers.get("Cache-Control")).toBe("private, no-store");
    expect(response.headers.get("X-Content-Type-Options")).toBe("nosniff");
  });

  it("impide que otro pasajero vea la foto de un vehículo ajeno (403)", async () => {
    mockRequireApiRole.mockResolvedValueOnce({
      ok: true,
      user: { id: "otro-pasajero", role: "PASSENGER" },
    });
    mockVehicleFindFirst.mockResolvedValueOnce({
      ownerId: "dueno-pasajero",
      photoUrl: "vehicles/auto.jpg",
    });

    const response = await getVehiclePhoto(new Request("http://localhost/test"), {
      params: Promise.resolve({ id: VALID_ID }),
    });

    expect(response.status).toBe(403);
    expect(mockGetBuffer).not.toHaveBeenCalled();
  });

  it("permite al administrador ver la foto de un vehículo en taquilla y devuelve 404 si falta el archivo", async () => {
    mockRequireApiRole.mockResolvedValueOnce({
      ok: true,
      user: { id: "admin-1", role: "ADMIN" },
    });
    mockVehicleFindFirst.mockResolvedValueOnce({
      ownerId: "dueno-pasajero",
      photoUrl: "vehicles/auto-viejo.jpg",
    });
    mockGetBuffer.mockResolvedValueOnce(null);

    const response = await getVehiclePhoto(new Request("http://localhost/test"), {
      params: Promise.resolve({ id: VALID_ID }),
    });

    expect(response.status).toBe(404);
  });

  it("sirve la foto de perfil del pasajero autenticado con cabeceras seguras", async () => {
    mockRequireApiRole.mockResolvedValueOnce({
      ok: true,
      user: { id: "pasajero-1", role: "PASSENGER" },
    });
    mockUserFindFirst.mockResolvedValueOnce({ photoUrl: "profiles/avatar.png" });
    mockGetBuffer.mockResolvedValueOnce({
      buffer: Buffer.from([0x89, 0x50, 0x4e, 0x47]),
      contentType: "image/png",
    });

    const response = await getProfilePhoto();

    expect(response.status).toBe(200);
    expect(response.headers.get("Content-Type")).toBe("image/png");
    expect(response.headers.get("Cache-Control")).toBe("private, no-store");
  });
});
