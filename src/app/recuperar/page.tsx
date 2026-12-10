import type { Metadata } from "next";

import { AuthShell } from "@/components/auth/auth-shell";

import { RequestResetForm } from "./request-reset-form";

export const metadata: Metadata = { title: "Recuperar contraseña" };

export default function RequestResetPage() {
  return (
    <AuthShell title="Recupera tu contraseña" subtitle="Te enviaremos un enlace a tu correo.">
      <RequestResetForm />
    </AuthShell>
  );
}
