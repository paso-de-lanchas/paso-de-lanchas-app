"use server";

import { redirect, RedirectType } from "next/navigation";

import { DomainError } from "@/domain/shared/domain-error";
import { signIn, signOut } from "@/lib/auth/auth";

export interface LoginState {
  error?: string;
  /** `warning`: no es un error del usuario (p. ej. su computadora espera aprobación). */
  tone?: "error" | "warning";
  email?: string;
}

/** Casos en los que el usuario no se equivocó: hay que esperar o pedir algo. */
const WARNING_CODES = new Set(["DEVICE_PENDING", "ACCOUNT_LOCKED"]);

/** Formulario de inicio de sesión (RF-003). */
export async function loginAction(_prev: LoginState, formData: FormData): Promise<LoginState> {
  const email = String(formData.get("email") ?? "");
  let redirectTo: string;
  try {
    const result = await signIn({
      email,
      password: String(formData.get("password") ?? ""),
      next: String(formData.get("next") ?? "") || undefined,
    });
    redirectTo = result.redirectTo;
  } catch (error) {
    if (error instanceof DomainError) {
      return {
        error: error.message,
        tone: WARNING_CODES.has(error.code) ? "warning" : "error",
        email,
      };
    }
    throw error;
  }
  // redirect() funciona lanzando una excepción: va fuera del try.
  redirect(redirectTo, RedirectType.replace);
}

/** Botón "Cerrar sesión" (RF-004). */
export async function logoutAction(): Promise<void> {
  await signOut();
  redirect("/login", RedirectType.replace);
}
