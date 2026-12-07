"use client";

import { MailCheck } from "lucide-react";
import Link from "next/link";
import { useActionState, useState } from "react";

import type { DockOption } from "@/application/staff/ports";
import { FieldError, FormAlert, SuccessBox } from "@/components/form-fields";
import { PhoneInput } from "@/components/forms/phone-input";
import { EMAIL_INPUT_PROPS, PERSON_NAME_INPUT_PROPS } from "@/domain/shared/input-limits";

import { createStaffAction, type CreateStaffState } from "../actions";
import { TemporaryPasswordBox } from "../temporary-password-box";

const compactInputClass =
  "border-line-strong text-ink placeholder:text-ink-muted/70 h-11 w-full rounded-[10px] border bg-white px-3 text-[15px] font-normal outline-none transition-[border-color,box-shadow] duration-150 focus-visible:border-super focus-visible:ring-4 focus-visible:ring-super/15 aria-[invalid=true]:border-danger-ink";

function TextField(props: {
  idPrefix: string;
  name: "fullName" | "email" | "phone";
  label: string;
  type: string;
  placeholder?: string;
  autoComplete: string;
  defaultValue?: string;
  error?: string;
}) {
  const id = `${props.idPrefix}-${props.name}`;
  return (
    <div className="flex flex-col gap-1">
      <label htmlFor={id} className="text-ink text-sm font-bold">
        {props.label}
      </label>
      {props.name === "phone" ? (
        <PhoneInput
          id={id}
          name={props.name}
          placeholder={props.placeholder}
          autoComplete={props.autoComplete}
          defaultValue={props.defaultValue}
          required
          aria-invalid={!!props.error}
          aria-describedby={`${id}-error`}
          className={compactInputClass}
        />
      ) : (
        <input
          id={id}
          name={props.name}
          {...(props.name === "fullName" ? PERSON_NAME_INPUT_PROPS : EMAIL_INPUT_PROPS)}
          type={props.type}
          placeholder={props.placeholder}
          autoComplete={props.autoComplete}
          defaultValue={props.defaultValue}
          required
          aria-invalid={!!props.error}
          aria-describedby={`${id}-error`}
          className={compactInputClass}
        />
      )}
      <FieldError id={`${id}-error`} message={props.error} />
    </div>
  );
}

/** Al pedir «Crear otra cuenta» se monta un formulario nuevo y vacío. */
export function NewStaffForm({
  docks,
  idPrefix = "staff",
}: {
  docks: DockOption[];
  idPrefix?: string;
}) {
  const [formKey, setFormKey] = useState(0);
  return (
    <StaffForm
      key={formKey}
      docks={docks}
      idPrefix={idPrefix}
      onCreateAnother={() => setFormKey((k) => k + 1)}
    />
  );
}

function StaffForm({
  docks,
  idPrefix,
  onCreateAnother,
}: {
  docks: DockOption[];
  idPrefix: string;
  onCreateAnother: () => void;
}) {
  const [state, formAction, pending] = useActionState<CreateStaffState, FormData>(
    createStaffAction,
    {},
  );
  const [role, setRole] = useState(state.values?.role ?? "ADMIN");
  const errors = state.fieldErrors ?? {};
  const values = state.values;

  if (state.created) {
    const { created } = state;
    return (
      <div className="flex flex-col gap-4">
        <SuccessBox title="Cuenta creada">
          <p>
            Se registró a <strong>{created.fullName}</strong> ({created.email}).
          </p>
          {created.emailSent && (
            <p className="flex items-start gap-1.5 text-xs">
              <MailCheck className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
              <span>
                Enviamos un enlace de activación de un solo uso (válido 48 h) a su correo. Quedará
                en <strong>Pendiente de primer acceso</strong> hasta que defina su contraseña.
              </span>
            </p>
          )}
        </SuccessBox>

        {!created.emailSent && created.temporaryPassword && (
          <TemporaryPasswordBox
            password={created.temporaryPassword}
            email={created.email}
            emailSent={false}
          />
        )}

        <div className="flex flex-wrap gap-4 text-sm">
          <Link
            href={`/superadmin/personal/${created.id}`}
            className="text-super font-bold underline underline-offset-4"
          >
            Ver la cuenta
          </Link>
          <button
            type="button"
            onClick={onCreateAnother}
            className="text-super cursor-pointer font-bold underline underline-offset-4"
          >
            Crear otra cuenta
          </button>
        </div>
      </div>
    );
  }

  return (
    <form action={formAction} className="flex flex-col gap-3.5">
      <fieldset className="flex flex-col gap-2">
        <legend className="text-ink mb-1 text-sm font-bold">Rol</legend>
        <div className="grid grid-cols-2 gap-2">
          {[
            { value: "ADMIN", label: "Administrador" },
            { value: "DRIVER", label: "Chofer" },
          ].map((option) => {
            const selected = role === option.value;
            return (
              <label
                key={option.value}
                className={
                  "flex min-h-11 cursor-pointer items-center justify-center rounded-[10px] border px-3 text-[15px] font-bold transition-colors duration-150 " +
                  (selected
                    ? "bg-super border-super text-white shadow-xs"
                    : "border-line-strong text-ink hover:bg-surface bg-white")
                }
              >
                <input
                  type="radio"
                  name="role"
                  value={option.value}
                  checked={selected}
                  onChange={() => setRole(option.value)}
                  className="sr-only"
                />
                {option.label}
              </label>
            );
          })}
        </div>
        <FieldError id={`${idPrefix}-role-error`} message={errors.role} />
      </fieldset>

      <TextField
        idPrefix={idPrefix}
        name="fullName"
        label="Nombre completo"
        type="text"
        placeholder="Ej. Sofía Méndez"
        autoComplete="off"
        defaultValue={values?.fullName}
        error={errors.fullName}
      />
      <TextField
        idPrefix={idPrefix}
        name="email"
        label="Correo electrónico"
        type="email"
        placeholder="sofia.mendez@pasolanchas.mx"
        autoComplete="off"
        defaultValue={values?.email}
        error={errors.email}
      />
      <TextField
        idPrefix={idPrefix}
        name="phone"
        label="Celular"
        type="tel"
        placeholder="921 123 4567"
        autoComplete="off"
        defaultValue={values?.phone}
        error={errors.phone}
      />

      {role === "ADMIN" && (
        <>
          <div className="flex flex-col gap-1">
            <label htmlFor={`${idPrefix}-dockId`} className="text-ink text-sm font-bold">
              Muelle
            </label>
            <select
              id={`${idPrefix}-dockId`}
              name="dockId"
              required
              defaultValue={values?.dockId ?? ""}
              aria-invalid={!!errors.dockId}
              aria-describedby={`${idPrefix}-dockId-error`}
              className={compactInputClass}
            >
              <option value="" disabled>
                Elige un muelle
              </option>
              {docks.map((dock) => (
                <option key={dock.id} value={dock.id}>
                  {dock.name}
                </option>
              ))}
            </select>
            <FieldError id={`${idPrefix}-dockId-error`} message={errors.dockId} />
          </div>

          <div className="flex flex-col gap-1">
            <label htmlFor={`${idPrefix}-vesselScope`} className="text-ink text-sm font-bold">
              Área
            </label>
            <select
              id={`${idPrefix}-vesselScope`}
              name="vesselScope"
              defaultValue={values?.vesselScope ?? ""}
              aria-invalid={!!errors.vesselScope}
              aria-describedby={`${idPrefix}-vesselScope-error`}
              className={compactInputClass}
            >
              <option value="">General (Lanchas y Transbordador)</option>
              <option value="BOAT">Lanchas</option>
              <option value="FERRY">Transbordador</option>
            </select>
            <FieldError id={`${idPrefix}-vesselScope-error`} message={errors.vesselScope} />
          </div>
        </>
      )}

      <FormAlert message={state.error} />

      <button
        type="submit"
        disabled={pending}
        aria-busy={pending}
        className="pressable bg-super hover:bg-super-hover focus-visible:ring-super/40 flex h-12 w-full cursor-pointer touch-manipulation items-center justify-center rounded-[10px] text-[15px] font-bold text-white outline-none focus-visible:ring-4 disabled:cursor-not-allowed disabled:opacity-55"
      >
        {pending ? "Creando cuenta…" : "Crear cuenta"}
      </button>

      <p className="text-ink-muted text-xs leading-relaxed">
        Se envía un enlace de un solo uso (48 h) por correo para que la persona defina su
        contraseña. Nunca enviamos contraseñas por correo.
      </p>
    </form>
  );
}
