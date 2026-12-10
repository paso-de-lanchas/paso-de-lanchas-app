"use client";

import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { useActionState, useEffect, useRef } from "react";

import {
  FormAlert,
  inputClass,
  labelClass,
  linkClass,
  standaloneLinkClass,
  SubmitButton,
} from "@/components/form-fields";
import { PasswordInput } from "@/components/forms/password-input";
import { useFormValidation } from "@/components/forms/use-form-validity";
import { EMAIL_INPUT_PROPS } from "@/domain/shared/input-limits";
import { clearOfflineData } from "@/lib/offline-storage";

import { loginAction, type LoginState } from "./actions";

export function LoginForm() {
  // Segundo seguro (PWA): si la sesión venció sin cerrar sesión, al llegar al login se borra del
  // celular lo guardado para usar sin conexión (QR y última información del pasajero).
  useEffect(() => {
    void clearOfflineData();
  }, []);

  const searchParams = useSearchParams();
  const next = searchParams.get("next") ?? "";
  const verificationParam = searchParams.get("verificacion");
  const verification =
    verificationParam === "ok" ||
    verificationParam === "usado" ||
    verificationParam === "vencido" ||
    verificationParam === "invalido"
      ? verificationParam
      : null;
  const sessionParam = searchParams.get("sesion");
  const signedOutEverywhere = sessionParam === "cerrada-todos";
  const [state, formAction, pending] = useActionState<LoginState, FormData>(loginAction, {});
  const formRef = useRef<HTMLFormElement>(null);
  const { isValid, issues } = useFormValidation(formRef, state);

  return (
    <form ref={formRef} action={formAction} className="flex w-full flex-col gap-5">
      <input type="hidden" name="next" value={next} />

      <div className="flex flex-col gap-1.5">
        <label htmlFor="email" className={labelClass}>
          Correo electrónico
        </label>
        <input
          id="email"
          name="email"
          {...EMAIL_INPUT_PROPS}
          required
          // El correo se conserva si falla el intento; la contraseña no.
          defaultValue={state.email}
          placeholder="tucorreo@ejemplo.com"
          className={inputClass}
        />
      </div>

      <div className="flex flex-col gap-1.5">
        <label htmlFor="password" className={labelClass}>
          Contraseña
        </label>
        <PasswordInput
          id="password"
          name="password"
          autoComplete="current-password"
          required
          maxLength={256}
          className={inputClass}
        />
        <Link href="/recuperar" className={`${standaloneLinkClass} self-end text-sm`}>
          ¿Olvidaste tu contraseña?
        </Link>
      </div>

      {!state.error && verification === "ok" && (
        <p
          role="status"
          className="bg-success-bg text-success-ink rounded-xl border border-[#1e6b3a]/25 px-4 py-3 text-sm font-bold"
        >
          Confirmaste tu correo. Ya puedes iniciar sesión.
        </p>
      )}

      {/* Un enlace "usado" siempre dejó la cuenta confirmada (se marca y se activa en la misma
          transacción). Pasa cuando el antivirus del correo, p. ej. Outlook, lo abre antes que la
          persona: se avisa en positivo para no confundir. */}
      {!state.error && verification === "usado" && (
        <div
          role="status"
          className="bg-success-bg text-success-ink rounded-xl px-4 py-3 text-sm font-semibold"
        >
          Tu correo ya está confirmado. Ya puedes iniciar sesión.
        </div>
      )}

      {!state.error && verification === "vencido" && (
        <div
          role="alert"
          className="bg-warning-bg text-warning-ink rounded-xl border border-amber-300 px-4 py-3 text-sm font-semibold"
        >
          El enlace de confirmación venció.{" "}
          <Link href="/registro" className="font-bold underline underline-offset-4">
            Pide otro enlace
          </Link>
          .
        </div>
      )}

      {!state.error && verification === "invalido" && (
        <div
          role="alert"
          className="bg-danger-bg text-danger-ink rounded-xl border border-red-200 px-4 py-3 text-sm font-semibold"
        >
          El enlace de confirmación no es válido.{" "}
          <Link href="/registro" className="font-bold underline underline-offset-4">
            Pide otro enlace
          </Link>
          .
        </div>
      )}

      {!state.error && signedOutEverywhere && (
        <p
          role="status"
          className="bg-success-bg text-success-ink rounded-xl border border-[#1e6b3a]/25 px-4 py-3 text-sm font-bold"
        >
          Cerraste sesión en todos tus dispositivos.
        </p>
      )}

      <FormAlert message={state.error} tone={state.tone} />

      <SubmitButton pending={pending} pendingLabel="Entrando…" disabled={!isValid} issues={issues}>
        Iniciar sesión
      </SubmitButton>

      <p className="text-ink-muted text-center text-[15px]">
        ¿No tienes cuenta?{" "}
        <Link href="/registro" className={linkClass}>
          Crea una
        </Link>
      </p>
    </form>
  );
}
