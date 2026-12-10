import type { Metadata } from "next";
import { redirect, RedirectType } from "next/navigation";
import { Suspense, type ReactNode } from "react";

import { AuthShell } from "@/components/auth/auth-shell";
import { Skeleton, SkeletonRegion } from "@/components/ui/skeleton";
import { DomainError } from "@/domain/shared/domain-error";
import { verifyEmail } from "@/lib/auth/auth";

export const metadata: Metadata = { title: "Confirmar correo" };

interface VerifyEmailPageProps {
  searchParams: Promise<{ token?: string | string[] }>;
}

// Siempre termina en redirect() (que nunca regresa); el tipo lo declara como componente válido.
async function VerifyEmailRedirect({ searchParams }: VerifyEmailPageProps): Promise<ReactNode> {
  const { token } = await searchParams;
  const rawToken = typeof token === "string" ? token.trim() : "";

  let status: "ok" | "usado" | "vencido" | "invalido" = "invalido";
  if (rawToken) {
    try {
      await verifyEmail(rawToken);
      status = "ok";
    } catch (error) {
      if (error instanceof DomainError) {
        if (error.code === "LINK_USED") status = "usado";
        else if (error.code === "LINK_EXPIRED") status = "vencido";
        else status = "invalido";
      } else {
        throw error;
      }
    }
  }

  // Redirige a /login sin conservar el token en la URL final.
  redirect(`/login?verificacion=${status}`, RedirectType.replace);
}

export default function VerifyEmailPage(props: VerifyEmailPageProps) {
  return (
    <AuthShell title="Confirmando tu correo" subtitle="Un momento, estamos activando tu cuenta…">
      <Suspense
        fallback={
          <SkeletonRegion label="Confirmando tu correo…" className="flex w-full flex-col gap-3">
            <Skeleton className="h-12 w-full rounded-xl" />
            <Skeleton className="h-10 w-40 rounded-xl" />
          </SkeletonRegion>
        }
      >
        <VerifyEmailRedirect {...props} />
      </Suspense>
    </AuthShell>
  );
}
