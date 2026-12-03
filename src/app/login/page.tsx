import type { Metadata } from "next";
import { Suspense } from "react";

import { AuthShell } from "@/components/auth/auth-shell";

import { LoginForm } from "./login-form";

export const metadata: Metadata = { title: "Iniciar sesión" };

export default function LoginPage() {
  return (
    <AuthShell
      variant="hero"
      title="Inicia sesión"
      subtitle="Entra con tu correo y tu contraseña."
      footer={
        <p>
          ¿Eres del personal? Los administradores entran desde la computadora autorizada de su
          taquilla. Los choferes usan la cuenta que les dio el superadministrador.
        </p>
      }
    >
      {/* useSearchParams (para ?next=) necesita un Suspense alrededor. */}
      <Suspense>
        <LoginForm />
      </Suspense>
    </AuthShell>
  );
}
