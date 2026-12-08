import { z } from "zod";

import { normalizeEmail } from "@/domain/auth/email";
import { PASSWORD_MAX_LENGTH, passwordProblem } from "@/domain/auth/password-policy";
import { normalizeMexicanPhone } from "@/domain/auth/phone";

/**
 * Validadores compartidos de lista blanca (Zod 4) para formularios, Server Actions y rutas API.
 * Dominio puro: sin dependencias de Next.js, Prisma ni I/O.
 */

export const PERSON_NAME_MIN_LENGTH = 2;
export const PERSON_NAME_MAX_LENGTH = 80;
export const EMAIL_MAX_LENGTH = 254;
export const PLATE_MIN_LENGTH = 3;
export const PLATE_MAX_LENGTH = 10;

/** Letras Unicode (incluye acentos y ñ/Ñ), espacios, apóstrofo y guion. */
const PERSON_NAME_WHITELIST = /^[\p{L}\s'-]+$/u;

/** Placas: solo letras A-Z, dígitos 0-9 y guion (ya en mayúsculas). */
const PLATE_WHITELIST = /^[A-Z0-9-]+$/;

/** Caracteres de control ASCII (excluye salto de línea/tab en textos largos). */
const SINGLE_LINE_CONTROL_CHARS = /[\u0000-\u001F\u007F]/;
const MULTILINE_CONTROL_CHARS = /[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/;

/** Etiquetas HTML (p. ej. <script>, <b>, <img ...>) sin bloquear comparaciones como "< 30 min". */
const HTML_TAG_PATTERN = /<\/?[a-z][a-z0-9-]*(?:\s[^>]*)?\/?>/i;

/** Monto en pesos: entero o hasta 2 decimales, opcionalmente con signo positivo. */
const PESO_AMOUNT_PATTERN = /^\d+(?:\.\d{1,2})?$/;

/** Fecha ISO calendario YYYY-MM-DD. */
const ISO_DATE_PATTERN = /^(\d{4})-(\d{2})-(\d{2})$/;

export function hasHtmlTags(value: string): boolean {
  return HTML_TAG_PATTERN.test(value);
}

export function hasControlChars(value: string, allowNewlines = false): boolean {
  return allowNewlines
    ? MULTILINE_CONTROL_CHARS.test(value)
    : SINGLE_LINE_CONTROL_CHARS.test(value);
}

export interface PersonNameOptions {
  min?: number;
  max?: number;
  requiredMessage?: string;
  tooLongMessage?: string;
  invalidCharsMessage?: string;
}

/** Nombre de persona: letras con acentos/ñ, espacios, apóstrofo y guion (2–80 por defecto). */
export function personNameSchema(options: PersonNameOptions = {}) {
  const min = options.min ?? PERSON_NAME_MIN_LENGTH;
  const max = options.max ?? PERSON_NAME_MAX_LENGTH;
  const requiredMessage = options.requiredMessage ?? "Escribe un nombre válido.";
  const tooLongMessage =
    options.tooLongMessage ?? `El nombre no puede tener más de ${max} caracteres.`;
  const invalidCharsMessage =
    options.invalidCharsMessage ??
    "El nombre solo puede contener letras, espacios, apóstrofo o guion.";

  return z
    .string({ error: requiredMessage })
    .trim()
    .min(min, requiredMessage)
    .max(max, tooLongMessage)
    .refine((value) => !hasControlChars(value) && !hasHtmlTags(value), {
      message: invalidCharsMessage,
    })
    .refine((value) => PERSON_NAME_WHITELIST.test(value) && /\p{L}/u.test(value), {
      message: invalidCharsMessage,
    });
}

export interface EmailValidatorOptions {
  maxLength?: number;
  invalidMessage?: string;
  tooLongMessage?: string;
}

/** Correo electrónico: normalizado a minúsculas, Zod email y longitud máxima (≤ 254 por defecto). */
export function emailValidator(options: EmailValidatorOptions = {}) {
  const maxLength = options.maxLength ?? EMAIL_MAX_LENGTH;
  const invalidMessage = options.invalidMessage ?? "Escribe un correo válido.";
  const tooLongMessage = options.tooLongMessage ?? "El correo es demasiado largo.";

  return z
    .string({ error: invalidMessage })
    .trim()
    .max(maxLength, tooLongMessage)
    .transform(normalizeEmail)
    .pipe(z.email(invalidMessage));
}

export const sharedEmailSchema = emailValidator();

/** Celular mexicano: 10 dígitos, acepta espacios, guiones, paréntesis y +52; devuelve 10 dígitos. */
export function mexicanPhoneSchema(message = "Escribe un celular válido a 10 dígitos.") {
  return z.string({ error: message }).transform((value, ctx) => {
    const normalized = normalizeMexicanPhone(value);
    if (!normalized) {
      ctx.addIssue({ code: "custom", message });
      return z.NEVER;
    }
    return normalized;
  });
}

/** Celular mexicano opcional: vacío/null/undefined devuelve null. */
export function optionalMexicanPhoneSchema(message = "Escribe un celular válido a 10 dígitos.") {
  return z
    .union([z.string(), z.null(), z.undefined()])
    .optional()
    .transform((value, ctx) => {
      if (value === null || value === undefined) return null;
      const trimmed = value.trim();
      if (trimmed === "") return null;
      const normalized = normalizeMexicanPhone(trimmed);
      if (!normalized) {
        ctx.addIssue({ code: "custom", message });
        return z.NEVER;
      }
      return normalized;
    });
}

export interface PlateValidatorOptions {
  min?: number;
  max?: number;
  stripHyphens?: boolean;
}

/** Placas: A-Z, 0-9 y guion (3–10 por defecto), normalizadas a mayúsculas. */
export function plateValidator(options: PlateValidatorOptions = {}) {
  const min = options.min ?? PLATE_MIN_LENGTH;
  const max = options.max ?? PLATE_MAX_LENGTH;
  const stripHyphens = options.stripHyphens ?? false;

  return z
    .string({ error: "Las placas son obligatorias." })
    .trim()
    .transform((value) => {
      const upper = value.replace(/\s+/g, "").toUpperCase();
      return stripHyphens ? upper.replace(/-+/g, "") : upper;
    })
    .refine((value) => value.length >= min, {
      message: `Las placas deben tener al menos ${min} caracteres.`,
    })
    .refine((value) => value.length <= max, {
      message: `Las placas no pueden exceder ${max} caracteres.`,
    })
    .refine((value) => PLATE_WHITELIST.test(value) && /[A-Z0-9]/.test(value), {
      message: "Las placas solo pueden contener letras, números y guiones.",
    });
}

export interface PesoAmountOptions {
  min?: number;
  max?: number;
  invalidMessage?: string;
}

/** Monto en pesos: acepta número o cadena, hasta 2 decimales, dentro del rango indicado. */
export function pesoAmountSchema(options: PesoAmountOptions = {}) {
  const min = options.min ?? 0.01;
  const max = options.max ?? 100_000;
  const invalidMessage = options.invalidMessage ?? "Ingresa un monto válido con hasta 2 decimales.";

  return z.union([z.number(), z.string()]).transform((raw, ctx) => {
    const text = typeof raw === "number" ? String(raw) : raw.trim().replace(",", ".");
    if (!PESO_AMOUNT_PATTERN.test(text)) {
      ctx.addIssue({ code: "custom", message: invalidMessage });
      return z.NEVER;
    }
    const parsed = Number(text);
    if (!Number.isFinite(parsed)) {
      ctx.addIssue({ code: "custom", message: invalidMessage });
      return z.NEVER;
    }
    if (parsed < min) {
      ctx.addIssue({
        code: "custom",
        message: `El monto mínimo es $${min.toFixed(2)}.`,
      });
      return z.NEVER;
    }
    if (parsed > max) {
      ctx.addIssue({
        code: "custom",
        message: `El monto máximo es $${max.toFixed(2)}.`,
      });
      return z.NEVER;
    }
    return parsed;
  });
}

export interface TextValidatorOptions {
  min?: number;
  max: number;
  requiredMessage?: string;
  tooLongMessage?: string;
  unsafeMessage?: string;
}

/** Texto libre corto (una línea: motivos, títulos, nombres de computadora): sin control ni HTML. */
export function shortTextSchema(options: TextValidatorOptions) {
  const min = options.min ?? 1;
  const max = options.max;
  const requiredMessage = options.requiredMessage ?? "Este campo es obligatorio.";
  const tooLongMessage = options.tooLongMessage ?? `No puede exceder ${max} caracteres.`;
  const unsafeMessage =
    options.unsafeMessage ?? "El texto contiene caracteres o etiquetas no permitidas.";

  return z
    .string({ error: requiredMessage })
    .trim()
    .min(min, requiredMessage)
    .max(max, tooLongMessage)
    .refine((value) => !hasControlChars(value, false) && !hasHtmlTags(value), {
      message: unsafeMessage,
    });
}

/** Letras (con acentos), números, espacios y los signos `. - ' & / +` (marcas, modelos, nombres de producto). */
const PRODUCT_NAME_PATTERN = /^[\p{L}\p{N}][\p{L}\p{N} .'&/+-]*$/u;

/** Marca o modelo de un vehículo: lista blanca de caracteres, sin HTML ni símbolos raros. */
export function productNameSchema(options: TextValidatorOptions) {
  return shortTextSchema(options).refine((value) => PRODUCT_NAME_PATTERN.test(value), {
    message: options.unsafeMessage ?? "Usa solo letras, números, espacios y los signos . - ' & / +",
  });
}

/** Texto libre largo (mensajes de avisos, notas): permite saltos de línea, sin control ni HTML. */
export function longTextSchema(options: TextValidatorOptions) {
  const min = options.min ?? 1;
  const max = options.max;
  const requiredMessage = options.requiredMessage ?? "Este campo es obligatorio.";
  const tooLongMessage = options.tooLongMessage ?? `No puede exceder ${max} caracteres.`;
  const unsafeMessage =
    options.unsafeMessage ?? "El texto contiene caracteres o etiquetas no permitidas.";

  return z
    .string({ error: requiredMessage })
    .trim()
    .min(min, requiredMessage)
    .max(max, tooLongMessage)
    .refine((value) => !hasControlChars(value, true) && !hasHtmlTags(value), {
      message: unsafeMessage,
    });
}

/** Fecha calendario YYYY-MM-DD válida (rechaza fechas inexistentes como 2026-02-30). */
export function isoDateSchema(message = "Indica una fecha válida (AAAA-MM-DD).") {
  return z
    .string({ error: message })
    .trim()
    .refine((value) => {
      const match = ISO_DATE_PATTERN.exec(value);
      if (!match) return false;
      const year = Number(match[1]);
      const month = Number(match[2]);
      const day = Number(match[3]);
      if (month < 1 || month > 12 || day < 1 || day > 31) return false;
      const date = new Date(Date.UTC(year, month - 1, day));
      return (
        date.getUTCFullYear() === year &&
        date.getUTCMonth() === month - 1 &&
        date.getUTCDate() === day
      );
    }, message);
}

/** Identificador UUID estándar. */
export function uuidSchema(message = "El identificador no es válido.") {
  return z.uuid({ message });
}

export interface IntRangeOptions {
  min: number;
  max: number;
  message?: string;
}

/** Entero dentro de un rango (acepta número o cadena numérica). */
export function intRangeSchema(options: IntRangeOptions) {
  const message =
    options.message ?? `Ingresa un número entero entre ${options.min} y ${options.max}.`;

  return z.union([z.number(), z.string()]).transform((raw, ctx) => {
    if (typeof raw === "string" && raw.trim() === "") {
      ctx.addIssue({ code: "custom", message });
      return z.NEVER;
    }
    const parsed = typeof raw === "number" ? raw : Number(raw.trim());
    if (!Number.isSafeInteger(parsed) || parsed < options.min || parsed > options.max) {
      ctx.addIssue({ code: "custom", message });
      return z.NEVER;
    }
    return parsed;
  });
}

/** Contraseña nueva aplicando la política de `password-policy.ts`. */
export const sharedPasswordSchema = z
  .string({ error: "Escribe una contraseña." })
  .max(PASSWORD_MAX_LENGTH + 1)
  .superRefine((value, ctx) => {
    const problem = passwordProblem(value);
    if (problem) ctx.addIssue({ code: "custom", message: problem });
  });
