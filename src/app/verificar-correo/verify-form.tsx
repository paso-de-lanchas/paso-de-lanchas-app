"use client";

import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { useActionState } from "react";

import {
  FormAlert,
  primaryLinkClass,
  standaloneLinkClass,
  SubmitButton,
  SuccessBox,
} from "@/components/form-fields";

import { verifyEmailAction, type VerifyState } from "./actions";

/**
 * El enlace del correo abre esta página y la cuenta se activa al presionar el botón (no al
 * abrir el enlace), para que los revisores automáticos de correo no gasten el enlace.
 */
export function VerifyForm() {
  const token = useSearchParams().get("token") ?? "";
  const [state, formAction, pending] = useActionState<VerifyState, FormData>(verifyEmailAction, {});

  if (state.verified) {
    return (
      <div className="flex w-full flex-col gap-5">
        <SuccessBox title="¡Listo! Tu cuenta está activa.">
          <p>Ya puedes entrar con tu correo y tu contraseña.</p>
        </SuccessBox>
        <Link href="/login" className={primaryLinkClass}>
          Iniciar sesión
        </Link>
      </div>
    );
  }

  return (
    <form action={formAction} className="flex w-full flex-col gap-5">
      <input type="hidden" name="token" value={token} />
      {!token && (
        <FormAlert
          tone="warning"
          message="Abre esta página desde el enlace que te enviamos por correo."
        />
      )}
      <FormAlert message={state.error} />
      <SubmitButton pending={pending} pendingLabel="Confirmando…" disabled={!token}>
        Confirmar mi correo
      </SubmitButton>
      <div className="text-center">
        <Link href="/login" className={`${standaloneLinkClass} text-[15px]`}>
          Volver a iniciar sesión
        </Link>
      </div>
    </form>
  );
}
