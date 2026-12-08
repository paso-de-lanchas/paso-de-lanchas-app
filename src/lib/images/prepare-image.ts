/**
 * Prepara una foto en el navegador antes de subirla.
 *
 * Las fotos de la cámara del celular pesan 3–12 MB y las Server Actions de Next.js aceptan 1 MB
 * por defecto (y Vercel corta cualquier petición de más de 4.5 MB): por eso fallaban con la
 * pantalla "This page couldn't load", mientras que capturas y fotos de WhatsApp (ya comprimidas)
 * sí pasaban. Aquí la foto se reduce a 1600 px y JPEG antes de enviarla; el servidor la vuelve a
 * validar por magic bytes (JPEG, PNG o WebP, máx. 5 MB).
 */

/** Máximo que se acepta elegir (mismo límite que valida el servidor). */
export const MAX_PHOTO_BYTES = 5 * 1024 * 1024;
/** Máximo que se envía al servidor (por debajo de los 4.5 MB de Vercel y del `bodySizeLimit`). */
export const MAX_UPLOAD_BYTES = 3.5 * 1024 * 1024;
/** Por encima de esto se comprime aunque ya sea JPEG/PNG/WebP. */
const COMPRESS_ABOVE_BYTES = 800 * 1024;
const MAX_DIMENSION = 1600;
const ALLOWED_TYPES = ["image/jpeg", "image/png", "image/webp"];

export type PreparedPhoto = { ok: true; file: File } | { ok: false; message: string };

export function formatMegabytes(bytes: number): string {
  const mb = bytes / (1024 * 1024);
  return `${mb.toLocaleString("es-MX", { maximumFractionDigits: 1, minimumFractionDigits: 1 })} MB`;
}

/** Mensaje cuando no se pudo reducir la foto y pesa demasiado; `null` si su tamaño es aceptable. */
export function oversizeMessage(bytes: number): string | null {
  if (bytes > MAX_PHOTO_BYTES) {
    return `La foto pesa ${formatMegabytes(bytes)} y el máximo es 5 MB. Elige otra o tómala con menor resolución.`;
  }
  if (bytes > MAX_UPLOAD_BYTES) {
    return `No pudimos reducir esta foto (${formatMegabytes(bytes)}). Elige una foto JPEG, PNG o WebP más ligera.`;
  }
  return null;
}

async function decode(file: File): Promise<ImageBitmap | HTMLImageElement> {
  if (typeof createImageBitmap === "function") {
    try {
      return await createImageBitmap(file, { imageOrientation: "from-image" });
    } catch {
      // Algunos navegadores no aceptan opciones: se intenta con <img>.
    }
  }
  const url = URL.createObjectURL(file);
  try {
    const img = new Image();
    img.decoding = "async";
    img.src = url;
    await img.decode();
    return img;
  } finally {
    URL.revokeObjectURL(url);
  }
}

function toJpeg(canvas: HTMLCanvasElement, quality: number): Promise<Blob | null> {
  return new Promise((resolve) => canvas.toBlob(resolve, "image/jpeg", quality));
}

async function compress(file: File): Promise<File | null> {
  let source: ImageBitmap | HTMLImageElement;
  try {
    source = await decode(file);
  } catch {
    return null;
  }
  const width = "naturalWidth" in source ? source.naturalWidth : source.width;
  const height = "naturalHeight" in source ? source.naturalHeight : source.height;
  if (!width || !height) return null;

  let smallest: Blob | null = null;
  for (const [maxSide, quality] of [
    [MAX_DIMENSION, 0.82],
    [MAX_DIMENSION, 0.7],
    [1280, 0.65],
  ] as const) {
    const scale = Math.min(1, maxSide / Math.max(width, height));
    const canvas = document.createElement("canvas");
    canvas.width = Math.round(width * scale);
    canvas.height = Math.round(height * scale);
    const context = canvas.getContext("2d");
    if (!context) return null;
    context.fillStyle = "#ffffff"; // PNG con transparencia → fondo blanco en JPEG
    context.fillRect(0, 0, canvas.width, canvas.height);
    context.drawImage(source, 0, 0, canvas.width, canvas.height);
    const blob = await toJpeg(canvas, quality);
    if (blob && (!smallest || blob.size < smallest.size)) smallest = blob;
    if (smallest && smallest.size <= COMPRESS_ABOVE_BYTES) break;
  }
  if ("close" in source) source.close();
  if (!smallest) return null;
  return new File([smallest], file.name.replace(/\.[^.]+$/, "") + ".jpg", {
    type: "image/jpeg",
    lastModified: Date.now(),
  });
}

export async function prepareImageFile(file: File): Promise<PreparedPhoto> {
  const isAllowedType = ALLOWED_TYPES.includes(file.type);
  if (isAllowedType && file.size <= COMPRESS_ABOVE_BYTES) {
    return { ok: true, file };
  }

  const compressed = await compress(file);
  if (compressed && compressed.size <= MAX_UPLOAD_BYTES) {
    return { ok: true, file: compressed };
  }

  if (!isAllowedType) {
    return {
      ok: false,
      message: "Este formato de imagen no es compatible. Elige una foto JPEG, PNG o WebP.",
    };
  }
  const tooBig = oversizeMessage(file.size);
  return tooBig ? { ok: false, message: tooBig } : { ok: true, file };
}
