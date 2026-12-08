import { PASSWORD_MAX_LENGTH, PASSWORD_MIN_LENGTH } from "@/domain/auth/password-policy";

import {
  EMAIL_MAX_LENGTH,
  PERSON_NAME_MAX_LENGTH,
  PERSON_NAME_MIN_LENGTH,
  PLATE_MAX_LENGTH,
  PLATE_MIN_LENGTH,
} from "./validators";

/**
 * Constantes de atributos HTML derivadas directamente de los esquemas de `validators.ts`.
 * Fuente única para que cada `<input>` y `<textarea>` coincida exactamente con la validación del
 * servidor sin repetir números mágicos.
 */

export const PHONE_DIGITS_LENGTH = 10;

export const VESSEL_CODE_MAX_LENGTH = 10;
export const VESSEL_NAME_MAX_LENGTH = 60;
export const VESSEL_REGISTRATION_MAX_LENGTH = 30;
export const VESSEL_PASSENGER_CAPACITY_MIN = 1;
export const VESSEL_PASSENGER_CAPACITY_MAX = 500;
export const VESSEL_VEHICLE_CAPACITY_MIN = 0;
export const VESSEL_VEHICLE_CAPACITY_MAX = 200;

export const VEHICLE_BRAND_MAX = 40;
export const VEHICLE_MODEL_MAX = 40;

export const SHORT_REASON_MAX_LENGTH = 300;
export const LONG_REASON_MAX_LENGTH = 500;
export const ANNOUNCEMENT_TITLE_MIN_LENGTH = 3;
export const ANNOUNCEMENT_TITLE_MAX_LENGTH = 120;
export const ANNOUNCEMENT_MESSAGE_MIN_LENGTH = 5;
export const ANNOUNCEMENT_MESSAGE_MAX_LENGTH = 1000;
export const DEVICE_NAME_MIN_LENGTH = 2;
export const DEVICE_NAME_MAX_LENGTH = 60;
export const WAITLIST_LABEL_MAX_LENGTH = 80;
export const INCIDENT_TYPE_MAX_LENGTH = 40;
export const INCIDENT_DESCRIPTION_MAX_LENGTH = 500;

export const CASH_COUNTED_MAX = 1_000_000;
export const CASH_RECEIVED_MAX = 100_000;
export const WALLET_ADJUSTMENT_MAX = 100_000;
export const FARE_AMOUNT_MAX = 100_000;

export const PHONE_INPUT_PROPS = {
  type: "tel",
  inputMode: "numeric",
  autoComplete: "tel-national",
  pattern: "[0-9]{10}",
  minLength: PHONE_DIGITS_LENGTH,
  maxLength: PHONE_DIGITS_LENGTH,
} as const;

export const PLATE_INPUT_PROPS = {
  type: "text",
  minLength: PLATE_MIN_LENGTH,
  maxLength: PLATE_MAX_LENGTH,
  pattern: `[A-Za-z0-9\\-]{${PLATE_MIN_LENGTH},${PLATE_MAX_LENGTH}}`,
  autoCapitalize: "characters",
  spellCheck: false,
} as const;

export const PERSON_NAME_INPUT_PROPS = {
  type: "text",
  autoComplete: "name",
  minLength: PERSON_NAME_MIN_LENGTH,
  maxLength: PERSON_NAME_MAX_LENGTH,
} as const;

export const EMAIL_INPUT_PROPS = {
  type: "email",
  inputMode: "email",
  autoComplete: "email",
  autoCapitalize: "none",
  spellCheck: false,
  maxLength: EMAIL_MAX_LENGTH,
} as const;

export const PASSWORD_INPUT_PROPS = {
  minLength: PASSWORD_MIN_LENGTH,
  maxLength: PASSWORD_MAX_LENGTH,
} as const;

/** Mismo patrón que `productNameSchema` (validators.ts), en sintaxis del atributo HTML `pattern`. */
const PRODUCT_NAME_HTML_PATTERN = String.raw`[\p{L}\p{N}][\p{L}\p{N} .'&\/+\-]*`;
const PRODUCT_NAME_HINT = "Solo letras, números, espacios y los signos . - ' & / +";

export const VEHICLE_BRAND_INPUT_PROPS = {
  maxLength: VEHICLE_BRAND_MAX,
  pattern: PRODUCT_NAME_HTML_PATTERN,
  title: PRODUCT_NAME_HINT,
} as const;

export const VEHICLE_MODEL_INPUT_PROPS = {
  maxLength: VEHICLE_MODEL_MAX,
  pattern: PRODUCT_NAME_HTML_PATTERN,
  title: PRODUCT_NAME_HINT,
} as const;

export const VESSEL_CODE_INPUT_PROPS = {
  type: "text",
  minLength: 1,
  maxLength: VESSEL_CODE_MAX_LENGTH,
  autoCapitalize: "characters",
  spellCheck: false,
} as const;

export const VESSEL_NAME_INPUT_PROPS = {
  type: "text",
  minLength: 1,
  maxLength: VESSEL_NAME_MAX_LENGTH,
} as const;

export const VESSEL_REGISTRATION_INPUT_PROPS = {
  type: "text",
  minLength: 1,
  maxLength: VESSEL_REGISTRATION_MAX_LENGTH,
  autoCapitalize: "characters",
  spellCheck: false,
} as const;

export const VESSEL_PASSENGER_CAPACITY_INPUT_PROPS = {
  type: "number",
  inputMode: "numeric",
  min: VESSEL_PASSENGER_CAPACITY_MIN,
  max: VESSEL_PASSENGER_CAPACITY_MAX,
  step: 1,
} as const;

export const VESSEL_VEHICLE_CAPACITY_INPUT_PROPS = {
  type: "number",
  inputMode: "numeric",
  min: VESSEL_VEHICLE_CAPACITY_MIN,
  max: VESSEL_VEHICLE_CAPACITY_MAX,
  step: 1,
} as const;

export const SHORT_REASON_INPUT_PROPS = {
  minLength: 1,
  maxLength: SHORT_REASON_MAX_LENGTH,
} as const;

export const LONG_REASON_INPUT_PROPS = {
  minLength: 1,
  maxLength: LONG_REASON_MAX_LENGTH,
} as const;

export const ANNOUNCEMENT_TITLE_INPUT_PROPS = {
  type: "text",
  minLength: ANNOUNCEMENT_TITLE_MIN_LENGTH,
  maxLength: ANNOUNCEMENT_TITLE_MAX_LENGTH,
} as const;

export const ANNOUNCEMENT_MESSAGE_INPUT_PROPS = {
  minLength: ANNOUNCEMENT_MESSAGE_MIN_LENGTH,
  maxLength: ANNOUNCEMENT_MESSAGE_MAX_LENGTH,
} as const;

export const DEVICE_NAME_INPUT_PROPS = {
  type: "text",
  minLength: DEVICE_NAME_MIN_LENGTH,
  maxLength: DEVICE_NAME_MAX_LENGTH,
} as const;

export const WAITLIST_LABEL_INPUT_PROPS = {
  type: "text",
  maxLength: WAITLIST_LABEL_MAX_LENGTH,
} as const;

export const INCIDENT_TYPE_INPUT_PROPS = {
  type: "text",
  minLength: 1,
  maxLength: INCIDENT_TYPE_MAX_LENGTH,
} as const;

export const INCIDENT_DESCRIPTION_INPUT_PROPS = {
  minLength: 1,
  maxLength: INCIDENT_DESCRIPTION_MAX_LENGTH,
} as const;

export const CONTACT_SEARCH_INPUT_PROPS = {
  type: "text",
  maxLength: EMAIL_MAX_LENGTH,
} as const;

export const CANCEL_ACCOUNT_WORD_INPUT_PROPS = {
  type: "text",
  maxLength: 16,
  autoComplete: "off",
  autoCapitalize: "characters",
} as const;

export const CASH_COUNTED_INPUT_PROPS = {
  type: "number",
  inputMode: "decimal",
  min: 0,
  max: CASH_COUNTED_MAX,
  step: "0.01",
} as const;

export const CASH_RECEIVED_INPUT_PROPS = {
  type: "number",
  inputMode: "decimal",
  min: 0,
  max: CASH_RECEIVED_MAX,
  step: "0.50",
} as const;

export const WALLET_ADJUSTMENT_INPUT_PROPS = {
  type: "number",
  inputMode: "decimal",
  min: "0.01",
  max: WALLET_ADJUSTMENT_MAX,
  step: "0.01",
} as const;

export const FARE_AMOUNT_INPUT_PROPS = {
  type: "number",
  inputMode: "decimal",
  min: 0,
  max: FARE_AMOUNT_MAX,
  step: "0.01",
} as const;

/**
 * Normaliza entrada de celular en el cliente (al escribir o pegar "229 123 4567" o "+52 229 123 4567"):
 * quita prefijo +52 cuando quedan 10 dígitos, conserva solo dígitos y recorta a 10 caracteres.
 */
export function sanitizeMexicanPhoneInput(raw: string): string {
  const withoutSeparators = raw.replace(/[\s\-().]/g, "");
  const withoutPrefix = withoutSeparators.replace(/^\+?52(?=\d{10}$)/, "");
  return withoutPrefix.replace(/\D+/g, "").slice(0, PHONE_DIGITS_LENGTH);
}
