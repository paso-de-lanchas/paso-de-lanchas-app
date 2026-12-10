import { ArrowLeft } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { Suspense } from "react";

import { AuthShell } from "@/components/auth/auth-shell";
import { standaloneLinkClass } from "@/components/form-fields";
import { LogoutButton } from "@/components/logout-button";
import { SectionLoading } from "@/components/section-loading";
import { homePathFor } from "@/domain/auth/roles";
import { getCurrentUser } from "@/lib/auth/auth";

import { ChangePasswordForm } from "./change-password-form";

export const metadata: Metadata = { title: "Cambiar contraseña" };

/**
 * Cambiar contraseña (RF-006), para todos los roles. Con contraseña temporal (RF-013) es la
 * única pantalla permitida: aquí no se usa requireUser, que mandaría de vuelta a esta misma.
 */
export default function ChangePasswordPage() {
  // Leer la sesión (cookie) es un dato de la petición: va dentro de Suspense.
  return (
    <Suspense fallback={<SectionLoading />}>
      <ChangePassword />
    </Suspense>
  );
}

async function ChangePassword() {
  const user = await getCurrentUser();
  if (!user) redirect("/login?next=/cuenta/cambiar-contrasena");
  const temporary = user.mustChangePassword;

  return (
    <AuthShell
      title="Cambia tu contraseña"
      subtitle={
        temporary
          ? "Tu contraseña es temporal. Elige una nueva para continuar."
          : `Hola, ${user.fullName}. Escribe tu contraseña actual y la nueva.`
      }
      topBar={
        <>
          {temporary ? (
            <span />
          ) : (
            <Link href={homePathFor(user.role)} className={`${standaloneLinkClass} text-sm`}>
              <ArrowLeft className="size-4" aria-hidden="true" />
              Volver
            </Link>
          )}
          <LogoutButton />
        </>
      }
    >
      <ChangePasswordForm temporary={temporary} />
    </AuthShell>
  );
}
