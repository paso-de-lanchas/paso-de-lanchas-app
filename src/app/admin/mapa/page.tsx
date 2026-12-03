import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";

import { createGetLiveMap } from "@/application/map/get-live-map";
import { LiveMap } from "@/components/live-map/live-map";
import { SkeletonMap } from "@/components/ui/skeleton";
import { createPrismaLiveMapRepository } from "@/infrastructure/map/prisma-live-map-repository";
import { requireRole } from "@/lib/auth/require-role";

export const metadata: Metadata = { title: "Mapa en vivo | Administrador" };

async function AdminMap() {
  await requireRole("ADMIN", "SUPERADMIN");
  const initial = await createGetLiveMap({ repo: createPrismaLiveMapRepository() })();
  return <LiveMap initial={initial} showOccupancy layout="sidebar" />;
}

/** Todas las embarcaciones en tránsito con su ocupación y alertas (RF-081). */
export default function AdminMapPage() {
  return (
    <main className="mx-auto flex w-full max-w-6xl flex-1 flex-col gap-5 px-4 py-6 sm:px-6">
      <header className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <p className="text-brand-accent text-xs font-bold tracking-wider uppercase">
            Seguimiento en tiempo real
          </p>
          <h1 className="font-heading text-ink mt-0.5 text-2xl font-bold tracking-tight sm:text-3xl">
            Mapa en vivo
          </h1>
          <p className="text-ink-muted mt-0.5 text-sm">
            Embarcaciones en tránsito, chofer, ocupación, llegada estimada y alertas de tiempo
            máximo de cruce.
          </p>
        </div>
        <Link
          href="/admin/operacion"
          className="border-line-strong text-ink hover:bg-surface inline-flex min-h-10 items-center rounded-xl border bg-white px-4 text-sm font-bold"
        >
          Ir a Operación
        </Link>
      </header>
      <Suspense fallback={<SkeletonMap />}>
        <AdminMap />
      </Suspense>
    </main>
  );
}
