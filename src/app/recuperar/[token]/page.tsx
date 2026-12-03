import type { Metadata } from "next";
import { Suspense } from "react";

import { AuthShell } from "@/components/auth/auth-shell";

import { ResetForm } from "./reset-form";

// El token va en la dirección: que no se mande a otros sitios en el encabezado Referer.
export const metadata: Metadata = { title: "Contraseña nueva", referrer: "no-referrer" };

async function ResetFormForToken({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  return <ResetForm token={token} />;
}

/** Elegir contraseña nueva con el enlace del correo (RF-005). */
export default function ResetPasswordPage({ params }: PageProps<"/recuperar/[token]">) {
  return (
    <AuthShell title="Elige tu contraseña nueva" subtitle="El enlace sirve una sola vez.">
      {/* Leer el token de la dirección es un dato de la petición: va dentro de Suspense. */}
      <Suspense>
        <ResetFormForToken params={params} />
      </Suspense>
    </AuthShell>
  );
}
