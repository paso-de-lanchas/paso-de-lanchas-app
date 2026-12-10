"use client";

import Link from "next/link";
import { useActionState, useRef } from "react";

import {
  FormAlert,
  NEW_PASSWORD_HELP,
  NEW_PASSWORD_PATTERN,
  PasswordField,
  primaryLinkClass,
  standaloneLinkClass,
  SubmitButton,
  SuccessBox,
} from "@/components/form-fields";
import { useFormValidation } from "@/components/forms/use-form-validity";

import { resetPasswordAction, type ResetState } from "../actions";

export function ResetForm({ token }: { token: string }) {
  const [state, formAction, pending] = useActionState<ResetState, FormData>(
    resetPasswordAction,
    {},
  );
  const formRef = useRef<HTMLFormElement>(null);
  const { isValid, issues } = useFormValidation(formRef, state);
  const errors = state.fieldErrors ?? {};

  if (state.done) {
    return (
      <div className="flex w-full flex-col gap-5">
        <SuccessBox title="¡Listo! Tu contraseña cambió.">
          <p>Cerramos tus sesiones abiertas. Entra con tu contraseña nueva.</p>
        </SuccessBox>
        <Link href="/login" className={primaryLinkClass}>
          Iniciar sesión
        </Link>
      </div>
    );
  }

  return (
    <form ref={formRef} action={formAction} className="flex w-full flex-col gap-5 text-left">
      <input type="hidden" name="token" value={token} />
      <PasswordField
        name="password"
        label="Contraseña nueva"
        autoComplete="new-password"
        minLength={8}
        pattern={NEW_PASSWORD_PATTERN}
        title={NEW_PASSWORD_HELP}
        help={NEW_PASSWORD_HELP}
        error={errors.password}
      />
      <PasswordField
        name="confirmPassword"
        label="Repite la contraseña nueva"
        autoComplete="new-password"
        minLength={8}
        error={errors.confirmPassword}
      />
      <FormAlert message={state.error} />
      {state.error && (
        <div className="text-center">
          <Link href="/recuperar" className={`${standaloneLinkClass} text-[15px]`}>
            Pedir un enlace nuevo
          </Link>
        </div>
      )}
      <SubmitButton pending={pending} pendingLabel="Guardando…" disabled={!isValid} issues={issues}>
        Guardar contraseña
      </SubmitButton>
    </form>
  );
}
