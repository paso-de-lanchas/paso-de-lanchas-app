import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";

import { createGetDriverDetail } from "@/application/drivers/list-drivers";
import { SkeletonCard, SkeletonHeader, SkeletonRegion } from "@/components/ui/skeleton";
import { PrismaDriverRepository } from "@/infrastructure/drivers/prisma-driver.repository";
import { requireRole } from "@/lib/auth/require-role";

import { DriverDetailClient, type DriverDetailView } from "./driver-detail-client";

export const metadata: Metadata = { title: "Detalle de chofer | Superadministrador" };

const dateTimeFormat = new Intl.DateTimeFormat("es-MX", {
  timeZone: "America/Mexico_City",
  dateStyle: "medium",
  timeStyle: "short",
});

interface ChoferDetailPageProps {
  params: Promise<{ id: string }>;
}

async function DriverDetailContent({ params }: ChoferDetailPageProps) {
  await requireRole("SUPERADMIN");

  const { id } = await params;
  const getDetail = createGetDriverDetail(new PrismaDriverRepository());
  const { driver, vessels } = await getDetail(id);

  if (!driver) {
    notFound();
  }

  const plainDriver: DriverDetailView = {
    id: driver.id,
    email: driver.email,
    fullName: driver.fullName,
    phone: driver.phone,
    photoUrl: driver.photoUrl,
    status: driver.status,
    inTransitNow: driver.inTransitNow ?? false,
    tripsToday: driver.tripsToday ?? 0,
    activeAssignments: driver.activeAssignments.map((a) => ({
      id: a.id,
      vesselId: a.vesselId,
      vesselCode: a.vesselCode,
      vesselName: a.vesselName,
      assignedAtLabel: dateTimeFormat.format(a.assignedAt),
      inUse: a.inUse ?? false,
    })),
    assignmentHistory: driver.assignmentHistory.map((item) => ({
      id: item.id,
      vesselId: item.vesselId,
      vesselCode: item.vesselCode,
      vesselName: item.vesselName,
      assignedAtLabel: dateTimeFormat.format(item.assignedAt),
      unassignedAtLabel: item.unassignedAt ? dateTimeFormat.format(item.unassignedAt) : null,
      inUse: item.inUse ?? false,
    })),
    recentTrips: (driver.recentTrips ?? []).map((trip) => ({
      id: trip.id,
      vesselCode: trip.vesselCode,
      vesselName: trip.vesselName,
      originDockName: trip.originDockName,
      destinationDockName: trip.destinationDockName,
      occupiedSeats: trip.occupiedSeats,
      status: trip.status,
      departedAtLabel: trip.departedAt ? dateTimeFormat.format(trip.departedAt) : "Sin hora",
    })),
  };

  return (
    <div className="space-y-6">
      <header className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <p className="text-brand-accent text-xs font-bold tracking-wider uppercase">
            Gestión de choferes
          </p>
          <div className="mt-0.5 flex flex-wrap items-center gap-2.5">
            <h1 className="font-heading text-ink text-2xl font-bold tracking-tight sm:text-3xl">
              {driver.fullName}
            </h1>
            {plainDriver.inTransitNow && (
              <span className="bg-brand-accent rounded-full px-2.5 py-0.5 text-xs font-bold text-white">
                En viaje ahora
              </span>
            )}
          </div>
          <p className="text-ink-muted mt-0.5 text-sm">
            {plainDriver.tripsToday} {plainDriver.tripsToday === 1 ? "viaje hoy" : "viajes hoy"} ·{" "}
            {driver.email}
          </p>
        </div>

        <Link
          href="/superadmin/choferes"
          className="border-line-strong text-ink hover:bg-surface inline-flex min-h-10 items-center rounded-xl border bg-white px-4 text-sm font-semibold"
        >
          ← Volver a choferes
        </Link>
      </header>

      <DriverDetailClient driver={plainDriver} vessels={vessels} />
    </div>
  );
}

export default function ChoferDetailPage({ params }: ChoferDetailPageProps) {
  return (
    <main className="mx-auto w-full max-w-6xl px-4 py-6 sm:px-6">
      <Suspense
        fallback={
          <SkeletonRegion label="Cargando detalle de chofer…" className="space-y-6">
            <SkeletonHeader showBack={false} hasSubtitle={false} />
            <div className="grid gap-6 lg:grid-cols-2">
              <SkeletonCard lines={4} hasAction />
              <SkeletonCard lines={4} hasAction />
            </div>
          </SkeletonRegion>
        }
      >
        <DriverDetailContent params={params} />
      </Suspense>
    </main>
  );
}
