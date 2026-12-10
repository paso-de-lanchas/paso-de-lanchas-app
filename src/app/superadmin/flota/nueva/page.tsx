import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";

import { SkeletonForm, SkeletonHeader, SkeletonRegion } from "@/components/ui/skeleton";
import { nextFreeVesselCodes } from "@/domain/fleet/vessel-code";
import { prisma } from "@/infrastructure/db/prisma";
import { PrismaVesselRepository } from "@/infrastructure/fleet/prisma-vessel-repository";
import { requireRole } from "@/lib/auth/require-role";

import { createVesselAction } from "../actions";
import { VesselForm } from "../vessel-form";

export const metadata: Metadata = {
  title: "Nueva embarcación | Superadministrador",
};

async function NewVesselContent() {
  await requireRole("SUPERADMIN");

  const repo = new PrismaVesselRepository(prisma);
  const usedCodes = await repo.listUsedCodes();
  const freeCodesByKind = {
    BOAT: nextFreeVesselCodes("BOAT", usedCodes),
    FERRY: nextFreeVesselCodes("FERRY", usedCodes),
  };

  return (
    <div className="space-y-6">
      <header className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <p className="text-brand-accent text-xs font-bold tracking-wider uppercase">Flota</p>
          <h1 className="font-heading text-ink mt-0.5 text-2xl font-bold tracking-tight sm:text-3xl">
            Registrar embarcación
          </h1>
        </div>

        <Link
          href="/superadmin/flota"
          className="border-line-strong text-ink hover:bg-surface inline-flex min-h-10 items-center rounded-xl border bg-white px-4 text-sm font-semibold"
        >
          ← Volver a flota
        </Link>
      </header>

      <VesselForm mode="create" freeCodesByKind={freeCodesByKind} action={createVesselAction} />
    </div>
  );
}

export default function NuevaEmbarcacionPage() {
  return (
    <main className="mx-auto w-full max-w-4xl px-4 py-6 sm:px-6">
      <Suspense
        fallback={
          <SkeletonRegion label="Cargando formulario de embarcación…" className="space-y-6">
            <SkeletonHeader showBack={false} hasSubtitle={false} />
            <SkeletonForm fields={6} />
          </SkeletonRegion>
        }
      >
        <NewVesselContent />
      </Suspense>
    </main>
  );
}
