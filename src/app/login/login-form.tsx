"use client";

import { LoaderCircle } from "lucide-react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { useActionState } from "react";

import { FormAlert, inputClass, labelClass, submitClass } from "@/components/form-fields";
import { PasswordInput } from "@/components/forms/password-input";

import { loginAction, type LoginState } from "./actions";

const linkClass =
  "text-brand-accent decoration-brand-accent/40 hover:decoration-brand-accent rounded font-bold underline underline-offset-4 outline-none focus-visible:ring-2 focus-visible:ring-brand-accent/40";

export function LoginForm() {
  const next = useSearchParams().get("next") ?? "";
  const [state, formAction, pending] = useActionState<LoginState, FormData>(loginAction, {});

  return (
    <form action={formAction} className="flex w-full flex-col gap-5">
      <input type="hidden" name="next" value={next} />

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
          maxLength={120}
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
        <Link href="/recuperar" className={`${linkClass} mt-1 self-end text-sm`}>
          ¿Olvidaste tu contraseña?
        </Link>
      </div>

      <FormAlert message={state.error} tone={state.tone} />

      <button type="submit" disabled={pending} className={submitClass}>
        {pending && <LoaderCircle className="size-5 animate-spin" aria-hidden="true" />}
        {pending ? "Entrando…" : "Iniciar sesión"}
      </button>

      <p className="text-ink-muted text-center text-[15px]">
        ¿No tienes cuenta?{" "}
        <Link href="/registro" className={linkClass}>
          Crea una
        </Link>
      </p>
    </form>
  );
}
