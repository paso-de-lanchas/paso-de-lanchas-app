"use client";

import Link from "next/link";
import { useActionState } from "react";

import {
  FormAlert,
  NEW_PASSWORD_HELP,
  PasswordField,
  primaryLinkClass,
  standaloneLinkClass,
  SubmitButton,
  SuccessBox,
} from "@/components/form-fields";

import { resetPasswordAction, type ResetState } from "../actions";

export function ResetForm({ token }: { token: string }) {
  const [state, formAction, pending] = useActionState<ResetState, FormData>(
    resetPasswordAction,
    {},
  );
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
    <form action={formAction} className="flex w-full flex-col gap-5 text-left">
      <input type="hidden" name="token" value={token} />
      <PasswordField
        name="password"
        label="Contraseña nueva"
        autoComplete="new-password"
        help={NEW_PASSWORD_HELP}
        error={errors.password}
      />
      <PasswordField
        name="confirmPassword"
        label="Repite la contraseña nueva"
        autoComplete="new-password"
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
      <SubmitButton pending={pending} pendingLabel="Guardando…">
        Guardar contraseña
      </SubmitButton>
    </form>
  );
}
