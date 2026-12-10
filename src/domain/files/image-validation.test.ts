import { describe, expect, it } from "vitest";

import {
  detectImageMimeFromMagicBytes,
  isSafeStoragePathname,
  MAX_IMAGE_FILE_BYTES,
  validateImageBuffer,
} from "./image-validation";

const JPEG_HEADER = Uint8Array.from([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10]);
const PNG_HEADER = Uint8Array.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00]);
const WEBP_HEADER = Uint8Array.from([
  0x52, 0x49, 0x46, 0x46, 0x24, 0x00, 0x00, 0x00, 0x57, 0x45, 0x42, 0x50,
]);

describe("image-validation (magic bytes y tamaño)", () => {
  it("detecta JPEG, PNG y WebP por su firma binaria", () => {
    expect(detectImageMimeFromMagicBytes(JPEG_HEADER)).toBe("image/jpeg");
    expect(detectImageMimeFromMagicBytes(PNG_HEADER)).toBe("image/png");
    expect(detectImageMimeFromMagicBytes(WEBP_HEADER)).toBe("image/webp");
  });

  it("rechaza archivos falsos (HTML, SVG, PDF, texto) aunque digan ser imagen", () => {
    const svg = new TextEncoder().encode("<svg xmlns='http://www.w3.org/2000/svg'></svg>");
    const pdf = new TextEncoder().encode("%PDF-1.7\n");
    const gif = new TextEncoder().encode("GIF89a");

    expect(detectImageMimeFromMagicBytes(svg)).toBeNull();
    expect(detectImageMimeFromMagicBytes(pdf)).toBeNull();
    expect(detectImageMimeFromMagicBytes(gif)).toBeNull();
    expect(() => validateImageBuffer(svg)).toThrow(/JPEG, PNG o WebP/);
  });

  it("rechaza archivos vacíos y mayores a 5 MB", () => {
    expect(() => validateImageBuffer(new Uint8Array(0))).toThrow(/vacío/);
    const oversized = new Uint8Array(MAX_IMAGE_FILE_BYTES + 1);
    oversized.set(JPEG_HEADER);
    expect(() => validateImageBuffer(oversized)).toThrow(/5 MB/);
  });

  it("valida rutas internas seguras sin traversal", () => {
    expect(isSafeStoragePathname("credentials/abc-123.jpg")).toBe(true);
    expect(isSafeStoragePathname("vehicles/uuid.webp")).toBe(true);
    expect(isSafeStoragePathname("profiles/uuid.png")).toBe(true);
    expect(isSafeStoragePathname("../etc/passwd")).toBe(false);
    expect(isSafeStoragePathname("credentials/../secret.jpg")).toBe(false);
    expect(isSafeStoragePathname("https://evil.com/a.jpg")).toBe(false);
    expect(isSafeStoragePathname("other/file.jpg")).toBe(false);
  });
});
