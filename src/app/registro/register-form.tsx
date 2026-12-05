"use client";

import { ShieldCheck } from "lucide-react";
import Link from "next/link";
import { useActionState, useRef } from "react";

import {
  FieldError,
  FormAlert,
  inputClass,
  labelClass,
  linkClass,
  MEXICAN_PHONE_PATTERN,
  NEW_PASSWORD_HELP,
  NEW_PASSWORD_PATTERN,
  PasswordField,
  standaloneLinkClass,
  SubmitButton,
  SuccessBox,
} from "@/components/form-fields";
import { useFormValidity } from "@/components/forms/use-form-validity";

import { registerAction, type RegisterState } from "./actions";

export function RegisterForm() {
  const [state, formAction, pending] = useActionState<RegisterState, FormData>(registerAction, {});
  const formRef = useRef<HTMLFormElement>(null);
  const isValid = useFormValidity(formRef, state);
  const errors = state.fieldErrors ?? {};

  if (state.sentTo) {
    return (
      <div className="flex w-full flex-col gap-5">
        <SuccessBox title="Revisa tu correo">
          <p>
            Enviamos un enlace a <strong>{state.sentTo}</strong> para activar tu cuenta. Vence en 24
            horas. Si no lo ves, revisa la carpeta de spam.
          </p>
        </SuccessBox>
        <div className="text-center">
          <Link href="/login" className={`${standaloneLinkClass} text-[15px]`}>
            Volver a iniciar sesión
          </Link>
        </div>
      </div>
    );
  }

  return (
    <form ref={formRef} action={formAction} className="flex w-full flex-col gap-5 text-left">
      <div className="flex flex-col gap-1.5">
        <label htmlFor="fullName" className={labelClass}>
          Nombre completo
        </label>
        <input
          id="fullName"
          name="fullName"
          autoComplete="name"
          required
          minLength={2}
          maxLength={80}
          defaultValue={state.values?.fullName}
          placeholder="Tu nombre y apellidos"
          aria-invalid={!!errors.fullName}
          aria-describedby="fullName-error"
          className={inputClass}
        />
        <FieldError id="fullName-error" message={errors.fullName} />
      </div>

      <div className="flex flex-col gap-1.5">
        <label htmlFor="email" className={labelClass}>
          Correo electrónico
        </label>
        <input
          id="email"
          name="email"
          type="email"
          inputMode="email"
          autoComplete="email"
          autoCapitalize="none"
          spellCheck={false}
          required
          maxLength={254}
          defaultValue={state.values?.email}
          placeholder="tucorreo@ejemplo.com"
          aria-invalid={!!errors.email}
          aria-describedby="email-error"
          className={inputClass}
        />
        <FieldError id="email-error" message={errors.email} />
      </div>

      <div className="flex flex-col gap-1.5">
        <label htmlFor="phone" className={labelClass}>
          Celular
        </label>
        <input
          id="phone"
          name="phone"
          type="tel"
          autoComplete="tel-national"
          inputMode="tel"
          required
          maxLength={20}
          pattern={MEXICAN_PHONE_PATTERN}
          title="Escribe tu celular a 10 dígitos."
          placeholder="10 dígitos"
          defaultValue={state.values?.phone}
          aria-invalid={!!errors.phone}
          aria-describedby="phone-error"
          className={inputClass}
        />
        <FieldError id="phone-error" message={errors.phone} />
      </div>

      <PasswordField
        name="password"
        label="Contraseña"
        autoComplete="new-password"
        minLength={8}
        pattern={NEW_PASSWORD_PATTERN}
        title={NEW_PASSWORD_HELP}
        help={NEW_PASSWORD_HELP}
        error={errors.password}
      />

      <div className="border-line bg-surface/60 flex flex-col gap-2.5 rounded-2xl border p-4 text-sm">
        <p className="text-ink flex items-center gap-2 font-bold">
          <ShieldCheck className="text-brand-accent size-4 shrink-0" aria-hidden="true" />
          Aviso de privacidad
        </p>
        <p className="text-ink-muted leading-relaxed">
          Usamos tu nombre, correo y celular solo para tu cuenta, tu saldo y tus viajes. No los
          compartimos con nadie más.
        </p>
        <label className="text-ink flex min-h-11 cursor-pointer touch-manipulation items-center gap-2.5 font-bold">
          <input
            type="checkbox"
            name="acceptPrivacy"
            required
            aria-describedby="acceptPrivacy-error"
            className="accent-brand focus-visible:ring-brand-accent/40 size-5 shrink-0 cursor-pointer rounded focus-visible:ring-2"
          />
          <span>Leí y acepto el aviso de privacidad</span>
        </label>
        <FieldError id="acceptPrivacy-error" message={errors.acceptPrivacy} />
      </div>

      {state.error && !state.fieldErrors && <FormAlert message={state.error} />}

      <SubmitButton pending={pending} pendingLabel="Creando tu cuenta…" disabled={!isValid}>
        Crear cuenta
      </SubmitButton>

      <p className="text-ink-muted text-center text-[15px]">
        ¿Ya tienes cuenta?{" "}
        <Link href="/login" className={linkClass}>
          Inicia sesión
        </Link>
      </p>
    </form>
  );
}
