import { DomainError } from "@/domain/shared/domain-error";

export const MAX_IMAGE_FILE_BYTES = 5 * 1024 * 1024; // 5 MB

export const ALLOWED_IMAGE_MIME_TYPES = ["image/jpeg", "image/png", "image/webp"] as const;
export type AllowedImageMime = (typeof ALLOWED_IMAGE_MIME_TYPES)[number];

export type ImageExtension = ".jpg" | ".png" | ".webp";
export type FileFolder = "credentials" | "vehicles" | "profiles" | "vessels";

const SAFE_PATHNAME_PATTERN = /^(credentials|vehicles|profiles|vessels)\/[a-zA-Z0-9._-]+$/;

const MIME_TO_EXTENSION: Record<AllowedImageMime, ImageExtension> = {
  "image/jpeg": ".jpg",
  "image/png": ".png",
  "image/webp": ".webp",
};

const EXTENSION_TO_MIME: Record<string, AllowedImageMime> = {
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".png": "image/png",
  ".webp": "image/webp",
};

/**
 * Detecta el tipo real de la imagen inspeccionando sus magic bytes (firma binaria),
 * sin confiar en la extensión ni en el Content-Type enviado por el navegador.
 */
export function detectImageMimeFromMagicBytes(bytes: Uint8Array): AllowedImageMime | null {
  // JPEG: FF D8 FF
  if (bytes.length >= 3 && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) {
    return "image/jpeg";
  }

  // PNG: 89 50 4E 47 0D 0A 1A 0A
  if (
    bytes.length >= 8 &&
    bytes[0] === 0x89 &&
    bytes[1] === 0x50 &&
    bytes[2] === 0x4e &&
    bytes[3] === 0x47 &&
    bytes[4] === 0x0d &&
    bytes[5] === 0x0a &&
    bytes[6] === 0x1a &&
    bytes[7] === 0x0a
  ) {
    return "image/png";
  }

  // WebP: "RIFF" (0..3) + tamaño (4..7) + "WEBP" (8..11)
  if (
    bytes.length >= 12 &&
    bytes[0] === 0x52 &&
    bytes[1] === 0x49 &&
    bytes[2] === 0x46 &&
    bytes[3] === 0x46 &&
    bytes[8] === 0x57 &&
    bytes[9] === 0x45 &&
    bytes[10] === 0x42 &&
    bytes[11] === 0x50
  ) {
    return "image/webp";
  }

  return null;
}

export interface ValidatedImageInfo {
  mimeType: AllowedImageMime;
  extension: ImageExtension;
}

/** Valida tamaño (1 B – 5 MB) y firma binaria (JPEG, PNG o WebP). */
export function validateImageBuffer(bytes: Uint8Array): ValidatedImageInfo {
  if (bytes.byteLength === 0) {
    throw new DomainError("EMPTY_IMAGE_FILE", "El archivo de imagen está vacío.");
  }
  if (bytes.byteLength > MAX_IMAGE_FILE_BYTES) {
    throw new DomainError("IMAGE_TOO_LARGE", "La imagen no puede pesar más de 5 MB.");
  }
  const mimeType = detectImageMimeFromMagicBytes(bytes);
  if (!mimeType) {
    throw new DomainError(
      "INVALID_IMAGE_TYPE",
      "Solo se permiten imágenes reales en formato JPEG, PNG o WebP.",
    );
  }
  return { mimeType, extension: MIME_TO_EXTENSION[mimeType] };
}

/** Verifica que la ruta interna corresponda a una carpeta permitida y sin traversal. */
export function isSafeStoragePathname(pathname: string): boolean {
  if (!SAFE_PATHNAME_PATTERN.test(pathname)) return false;
  if (pathname.includes("..")) return false;
  return true;
}

export function mimeFromExtension(pathname: string): string {
  const dot = pathname.lastIndexOf(".");
  if (dot === -1) return "application/octet-stream";
  const ext = pathname.slice(dot).toLowerCase();
  return EXTENSION_TO_MIME[ext] ?? "application/octet-stream";
}

/**
 * Resuelve el `src` visible para una foto guardada en BD:
 * - Si es una clave segura del almacenamiento privado (`vessels/...`, `profiles/...`), usa la ruta API.
 * - Si es una URL antigua (`http://` o `https://`), la conserva tal cual sin romper filas existentes.
 * - Cualquier otro valor se ignora devolviendo `null`.
 */
export function resolveDisplayPhotoSrc(
  photoUrl: string | null | undefined,
  apiEndpoint: string,
): string | null {
  if (!photoUrl) return null;
  const trimmed = photoUrl.trim();
  if (!trimmed) return null;
  if (isSafeStoragePathname(trimmed)) return apiEndpoint;
  if (trimmed.startsWith("https://") || trimmed.startsWith("http://")) return trimmed;
  return null;
}
