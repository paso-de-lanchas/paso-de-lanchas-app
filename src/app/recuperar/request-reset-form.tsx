"use client";

import Link from "next/link";
import { useActionState, useRef } from "react";

import {
  FormAlert,
  inputClass,
  labelClass,
  standaloneLinkClass,
  SubmitButton,
  SuccessBox,
} from "@/components/form-fields";
import { useFormValidity } from "@/components/forms/use-form-validity";

import { requestResetAction, type RequestResetState } from "./actions";

export function RequestResetForm() {
  const [state, formAction, pending] = useActionState<RequestResetState, FormData>(
    requestResetAction,
    {},
  );
  const formRef = useRef<HTMLFormElement>(null);
  const isValid = useFormValidity(formRef, state);

  if (state.sentTo) {
    return (
      <div className="flex w-full flex-col gap-5">
        <SuccessBox title="Revisa tu correo">
          <p>
            Si <strong>{state.sentTo}</strong> tiene una cuenta, te enviamos un enlace para elegir
            una contraseña nueva. Vence en 30 minutos. Si no lo ves, revisa la carpeta de spam.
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
          defaultValue={state.email}
          placeholder="tucorreo@ejemplo.com"
          className={inputClass}
        />
      </div>

      <FormAlert message={state.error} />

      <SubmitButton pending={pending} pendingLabel="Enviando…" disabled={!isValid}>
        Enviar enlace
      </SubmitButton>

      <div className="text-center">
        <Link href="/login" className={`${standaloneLinkClass} text-[15px]`}>
          Volver a iniciar sesión
        </Link>
      </div>
    </form>
  );
}
