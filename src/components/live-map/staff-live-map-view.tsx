import Link from "next/link";
import { Suspense } from "react";

import { createGetLiveMap } from "@/application/map/get-live-map";
import { LiveMap } from "@/components/live-map/live-map";
import { SkeletonMap } from "@/components/ui/skeleton";
import { createPrismaLiveMapRepository } from "@/infrastructure/map/prisma-live-map-repository";
import { requireRole } from "@/lib/auth/require-role";

interface StaffLiveMapViewProps {
  role: "ADMIN" | "SUPERADMIN";
  actionLink?: {
    href: string;
    label: string;
  };
}

async function StaffLiveMapContent({ role }: { role: "ADMIN" | "SUPERADMIN" }) {
  await requireRole(role);
  const initial = await createGetLiveMap({ repo: createPrismaLiveMapRepository() })();
  return <LiveMap initial={initial} showOccupancy layout="sidebar" expandable />;
}

/** Vista compartida del mapa en vivo para personal (admin y superadmin), con ocupación y alertas (RF-081). */
export function StaffLiveMapView({ role, actionLink }: StaffLiveMapViewProps) {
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
        {actionLink ? (
          <Link
            href={actionLink.href}
            className="border-line-strong text-ink hover:bg-surface inline-flex min-h-10 items-center rounded-xl border bg-white px-4 text-sm font-bold"
          >
            {actionLink.label}
          </Link>
        ) : null}
      </header>
      <Suspense fallback={<SkeletonMap />}>
        <StaffLiveMapContent role={role} />
      </Suspense>
    </main>
  );
}
