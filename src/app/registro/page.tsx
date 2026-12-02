import type { Metadata } from "next";

import { AuthShell } from "@/components/auth/auth-shell";

import { RegisterForm } from "./register-form";

export const metadata: Metadata = { title: "Crear cuenta" };

/** Registro público: solo crea cuentas de pasajero (RF-007). */
export default function RegisterPage() {
  return (
    <AuthShell title="Crea tu cuenta" subtitle="Tu celular será tu boleto para cruzar el río.">
      <RegisterForm />
    </AuthShell>
  );
}
