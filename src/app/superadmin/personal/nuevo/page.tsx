import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";

import { SkeletonForm, SkeletonHeader, SkeletonRegion } from "@/components/ui/skeleton";
import { requireRole } from "@/lib/auth/require-role";
import { listDocks } from "@/lib/superadmin/staff";

import { NewStaffForm } from "./new-staff-form";

export const metadata: Metadata = { title: "Nueva cuenta del personal | Superadministrador" };

/** Alta dedicada de administrador o chofer (RF-116, RF-117). */
export default function NewStaffPage() {
  return (
    <Suspense
      fallback={
        <main className="mx-auto w-full max-w-lg px-4 py-8">
          <SkeletonRegion label="Cargando formulario…" className="space-y-6">
            <SkeletonHeader />
            <SkeletonForm fields={4} />
          </SkeletonRegion>
        </main>
      }
    >
      <NewStaff />
    </Suspense>
  );
}

async function NewStaff() {
  await requireRole("SUPERADMIN");
  const docks = await listDocks();
  return (
    <main className="mx-auto flex w-full max-w-lg flex-col gap-5 px-4 py-8">
      <Link
        href="/superadmin/personal"
        className="text-super text-sm font-bold underline underline-offset-4"
      >
        ← Volver a Cuentas del personal
      </Link>
      <div className="border-line flex flex-col gap-4 rounded-[18px] border bg-white p-6 shadow-xs">
        <div className="flex flex-col gap-1">
          <h1 className="font-heading text-ink text-2xl font-bold">Nueva cuenta del personal</h1>
          <p className="text-ink-muted text-sm">
            Se envía un enlace de un solo uso (48 h) por correo para que la persona defina su
            contraseña.
          </p>
        </div>
        <NewStaffForm docks={docks} idPrefix="nuevo" />
      </div>
    </main>
  );
}
