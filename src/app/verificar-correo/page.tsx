import type { Metadata } from "next";
import { Suspense } from "react";

import { AuthShell } from "@/components/auth/auth-shell";

import { VerifyForm } from "./verify-form";

export const metadata: Metadata = { title: "Confirmar correo" };

export default function VerifyEmailPage() {
  return (
    <AuthShell title="Confirma tu correo" subtitle="Un paso más para activar tu cuenta.">
      {/* useSearchParams (para ?token=) necesita un Suspense alrededor. */}
      <Suspense>
        <VerifyForm />
      </Suspense>
    </AuthShell>
  );
}
