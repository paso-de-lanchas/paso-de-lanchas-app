/** Piezas comunes de los formularios (login, registro, contraseñas, superadmin). */
import { CircleAlert, CircleCheck, LoaderCircle, TriangleAlert } from "lucide-react";
import { useId } from "react";

import { PasswordInput } from "@/components/forms/password-input";
import { BoatButton } from "@/components/ui/boat-button";

/** Campo de texto: 52 px de alto (dedo cómodo), borde con contraste 3:1 y anillo de foco visible. */
export const inputClass =
  "border-line-strong text-ink placeholder:text-ink-muted/70 h-[52px] w-full rounded-xl border bg-white px-4 text-base font-normal outline-none transition-[border-color,box-shadow] duration-150 focus-visible:border-brand-accent focus-visible:ring-4 focus-visible:ring-brand-accent/15 aria-[invalid=true]:border-danger-ink";

/** Botón principal: se hunde al presionarlo; solo se deshabilita mientras se envía. */
export const submitClass =
  "pressable bg-brand hover:bg-brand-hover focus-visible:ring-brand-accent/40 flex h-14 w-full cursor-pointer touch-manipulation items-center justify-center gap-2 rounded-2xl text-lg font-bold text-white outline-none focus-visible:ring-4 disabled:cursor-not-allowed disabled:opacity-50 aria-busy:cursor-progress aria-busy:opacity-80";

/** Enlace de acción principal (misma presencia que el botón principal). */
export const primaryLinkClass =
  "pressable bg-brand hover:bg-brand-hover focus-visible:ring-brand-accent/40 flex h-14 w-full cursor-pointer touch-manipulation items-center justify-center gap-2 rounded-2xl text-lg font-bold text-white outline-none focus-visible:ring-4";

/** Enlace inline dentro de texto. */
export const linkClass =
  "text-brand-accent decoration-brand-accent/40 hover:decoration-brand-accent cursor-pointer rounded font-bold underline underline-offset-4 outline-none focus-visible:ring-2 focus-visible:ring-brand-accent/40";

/** Enlace independiente con área táctil mínima de 44 px. */
export const standaloneLinkClass =
  "text-brand-accent decoration-brand-accent/40 hover:decoration-brand-accent inline-flex min-h-11 cursor-pointer touch-manipulation items-center gap-1.5 rounded font-bold underline underline-offset-4 outline-none focus-visible:ring-2 focus-visible:ring-brand-accent/40";

/** Etiqueta de campo. */
export const labelClass = "text-ink text-[15px] font-bold";

export function SubmitButton({
  pending,
  pendingLabel,
  disabled,
  issues,
  children,
}: {
  pending: boolean;
  pendingLabel: string;
  disabled?: boolean;
  /** Motivos por los que el botón está deshabilitado (de `useFormValidation`). */
  issues?: readonly string[];
  children: React.ReactNode;
}) {
  const helpId = useId();
  const isInvalidDisabled = Boolean(disabled) && !pending;
  const isDisabled = pending || Boolean(disabled);

  return (
    <div className="flex w-full flex-col gap-1.5">
      <BoatButton
        type="submit"
        disabled={isDisabled}
        aria-busy={pending || undefined}
        aria-describedby={isInvalidDisabled ? helpId : undefined}
        className={pending ? "aria-busy:cursor-progress aria-busy:opacity-80" : undefined}
      >
        {pending && <LoaderCircle className="size-5 animate-spin" aria-hidden="true" />}
        {pending ? pendingLabel : children}
      </BoatButton>
      {isInvalidDisabled &&
        (issues && issues.length > 0 ? (
          <div id={helpId} className="text-ink-muted text-xs" aria-live="polite">
            <p className="text-center">Para continuar:</p>
            <ul className="mx-auto mt-1 flex max-w-sm list-disc flex-col gap-0.5 pl-5">
              {issues.map((issue) => (
                <li key={issue}>{issue}</li>
              ))}
            </ul>
          </div>
        ) : (
          <p id={helpId} className="text-ink-muted text-center text-xs">
            Completa los campos obligatorios para continuar.
          </p>
        ))}
    </div>
  );
}

export function FieldError({ message, id }: { message?: string; id: string }) {
  if (!message) return null;
  return (
    <span id={id} className="text-danger-ink appear flex items-start gap-1.5 text-sm font-normal">
      <CircleAlert className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
      {message}
    </span>
  );
}

/**
 * Aviso del formulario. `error` para lo que el usuario debe corregir (rojo) y `warning` para
 * lo que no es su culpa y tiene que esperar o pedir (ámbar), como una computadora sin autorizar.
 */
export function FormAlert({
  message,
  tone = "error",
}: {
  message?: string;
  tone?: "error" | "warning";
}) {
  if (!message) return null;
  const Icon = tone === "warning" ? TriangleAlert : CircleAlert;
  return (
    <p
      role="alert"
      className={
        "appear flex items-start gap-2.5 rounded-xl p-3.5 text-left text-sm " +
        (tone === "warning" ? "bg-warning-bg text-warning-ink" : "bg-danger-bg text-danger-ink")
      }
    >
      <Icon className="mt-0.5 size-5 shrink-0" aria-hidden="true" />
      <span>{message}</span>
    </p>
  );
}

export function SuccessBox({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <div
      role="status"
      className="bg-success-bg text-success-ink appear flex items-start gap-2.5 rounded-2xl p-4 text-left text-sm leading-relaxed"
    >
      <CircleCheck className="mt-0.5 size-5 shrink-0" aria-hidden="true" />
      <div className="flex flex-col gap-2">
        <p className="text-[15px] font-bold">{title}</p>
        {children}
      </div>
    </div>
  );
}

interface PasswordFieldProps {
  name: string;
  label: string;
  autoComplete: "current-password" | "new-password";
  error?: string;
  help?: string;
  minLength?: number;
  pattern?: string;
  title?: string;
}

/** Campo de contraseña con mostrar/ocultar. La etiqueta va aparte para que su nombre sea solo `label`. */
export function PasswordField({
  name,
  label,
  autoComplete,
  error,
  help,
  minLength,
  pattern,
  title,
}: PasswordFieldProps) {
  const describedBy = [help && `${name}-help`, `${name}-error`].filter(Boolean).join(" ");
  return (
    <div className="flex flex-col gap-1.5">
      <label htmlFor={name} className={labelClass}>
        {label}
      </label>
      <PasswordInput
        id={name}
        name={name}
        autoComplete={autoComplete}
        required
        minLength={minLength}
        maxLength={128}
        pattern={pattern}
        title={title}
        aria-invalid={!!error}
        aria-describedby={describedBy}
        className={inputClass}
      />
      {help && (
        <span id={`${name}-help`} className="text-ink-muted text-sm font-normal">
          {help}
        </span>
      )}
      <FieldError id={`${name}-error`} message={error} />
    </div>
  );
}

export const NEW_PASSWORD_HELP = "Mínimo 8 caracteres, con al menos una letra y un número.";
export const NEW_PASSWORD_PATTERN = "(?=.*[A-Za-zÀ-ÿ])(?=.*\\d).{8,128}";
export const MEXICAN_PHONE_PATTERN = "[0-9]{10}";
