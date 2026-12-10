/**
 * Convierte la validez nativa de los campos (`ValidityState`) en motivos legibles para mostrar
 * junto al botón deshabilitado ("Falta Color", "Placas: solo letras, números y guiones").
 * Las reglas son las mismas que valida el servidor con Zod; esto solo las explica.
 */

export interface FieldIssueInput {
  label: string;
  type: string;
  /** Texto de ayuda del atributo `title` o `data-hint` (explica el formato permitido). */
  hint?: string;
  minLength?: number;
  maxLength?: number;
  min?: string;
  max?: string;
  validationMessage?: string;
  validity: Pick<
    ValidityState,
    | "valueMissing"
    | "typeMismatch"
    | "patternMismatch"
    | "tooShort"
    | "tooLong"
    | "rangeUnderflow"
    | "rangeOverflow"
    | "stepMismatch"
    | "badInput"
    | "customError"
  >;
}

const MAX_ISSUES = 4;

function cleanLabel(raw: string): string {
  return raw
    .replace(/\(opcional\)/gi, "")
    .replace(/\s+/g, " ")
    .replace(/[:*]\s*$/, "")
    .trim();
}

/** Mensaje para un campo inválido, o `null` si es válido. */
export function messageForFieldIssue(field: FieldIssueInput): string | null {
  const label = cleanLabel(field.label) || "Un campo";
  const v = field.validity;

  if (v.valueMissing) {
    return field.type === "checkbox" ? `Marca «${label}».` : `Falta ${label.toLowerCase()}.`;
  }
  if (v.badInput) return `${label}: escribe un número válido.`;
  if (v.typeMismatch) {
    if (field.type === "email") return `${label}: escribe un correo válido.`;
    return `${label}: el formato no es válido.`;
  }
  if (v.tooShort && field.minLength && field.minLength > 0) {
    return `${label}: escribe al menos ${field.minLength} caracteres.`;
  }
  if (v.tooLong && field.maxLength && field.maxLength > 0) {
    return `${label}: máximo ${field.maxLength} caracteres.`;
  }
  if (v.patternMismatch) {
    return field.hint
      ? `${label}: ${field.hint.charAt(0).toLowerCase()}${field.hint.slice(1)}`
      : `${label}: tiene caracteres no permitidos.`;
  }
  if (v.rangeUnderflow && field.min) return `${label}: el mínimo es ${field.min}.`;
  if (v.rangeOverflow && field.max) return `${label}: el máximo es ${field.max}.`;
  if (v.stepMismatch) return `${label}: la cantidad no es válida.`;
  if (v.customError && field.validationMessage) return field.validationMessage;
  if (v.tooShort || v.tooLong || v.rangeUnderflow || v.rangeOverflow) {
    return `${label}: revisa la longitud o el valor.`;
  }
  return null;
}

type FormField = HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement;

function labelFor(element: FormField): string {
  const explicit = element.getAttribute("data-label") ?? element.getAttribute("aria-label");
  if (explicit) return explicit;
  const fromLabel = element.labels?.[0]?.textContent;
  if (fromLabel) return fromLabel;
  const labelledBy = element.getAttribute("aria-labelledby");
  if (labelledBy) {
    const text = labelledBy
      .split(/\s+/)
      .map((id) => element.ownerDocument.getElementById(id)?.textContent ?? "")
      .join(" ");
    if (text.trim()) return text;
  }
  return element.getAttribute("placeholder") ?? element.name ?? "";
}

/** Lista los motivos por los que `form` no es válido (uno por campo, como máximo 4). */
export function describeFormIssues(form: HTMLFormElement): string[] {
  const issues: string[] = [];
  const seenNames = new Set<string>();

  for (const element of Array.from(form.elements)) {
    if (!(
      element instanceof HTMLInputElement ||
      element instanceof HTMLSelectElement ||
      element instanceof HTMLTextAreaElement
    )) {
      continue;
    }
    if (!element.willValidate || element.validity.valid) continue;
    if (element.name && seenNames.has(element.name)) continue;
    if (element.name) seenNames.add(element.name);

    const input = element instanceof HTMLInputElement ? element : null;
    const message = messageForFieldIssue({
      label: labelFor(element),
      type: element.type,
      hint: element.getAttribute("data-hint") ?? element.getAttribute("title") ?? undefined,
      minLength: input?.minLength ?? (element as HTMLTextAreaElement).minLength,
      maxLength: input?.maxLength ?? (element as HTMLTextAreaElement).maxLength,
      min: input?.min || undefined,
      max: input?.max || undefined,
      validationMessage: element.validationMessage,
      validity: element.validity,
    });
    if (message && !issues.includes(message)) issues.push(message);
    if (issues.length >= MAX_ISSUES) break;
  }

  return issues;
}
