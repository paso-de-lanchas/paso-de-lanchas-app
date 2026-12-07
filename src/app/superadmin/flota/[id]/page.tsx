import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { z } from "zod";

import { createGetVesselHistory } from "@/application/fleet/get-vessel-history";
import { VesselIcon } from "@/components/fleet/vessel-icon";
import {
  SkeletonCard,
  SkeletonForm,
  SkeletonHeader,
  SkeletonRegion,
} from "@/components/ui/skeleton";
import { resolveDisplayPhotoSrc } from "@/domain/files/image-validation";
import { nextFreeVesselCodes } from "@/domain/fleet/vessel-code";
import type { VesselStatus } from "@/domain/fleet/vessel-status";
import { prisma } from "@/infrastructure/db/prisma";
import { PrismaVesselRepository } from "@/infrastructure/fleet/prisma-vessel-repository";
import { PrismaVesselStatusRepository } from "@/infrastructure/fleet/prisma-vessel-status.repository";
import { requireRole } from "@/lib/auth/require-role";

import { updateVesselAction } from "../actions";
import { VesselForm } from "../vessel-form";
import { VesselStatusForm } from "./vessel-status-form";

export const metadata: Metadata = {
  title: "Gestionar embarcación | Superadministrador",
};

const uuidSchema = z.string().uuid();

const STATUS_LABELS: Record<VesselStatus, string> = {
  ACTIVE: "Activa",
  MAINTENANCE: "En mantenimiento",
  SEIZED: "Embargada por el SAT",
  OUT_OF_SERVICE: "Fuera de servicio",
};

const STATUS_STYLES: Record<VesselStatus, string> = {
  ACTIVE: "bg-success-bg text-success-ink",
  MAINTENANCE: "bg-warning-bg text-warning-ink",
  SEIZED: "bg-danger-bg text-danger-ink",
  OUT_OF_SERVICE: "bg-slate-200 text-slate-800",
};

const dateTimeFormatter = new Intl.DateTimeFormat("es-MX", {
  dateStyle: "medium",
  timeStyle: "short",
  timeZone: "America/Mexico_City",
});

interface EditarEmbarcacionPageProps {
  params: Promise<{ id: string }>;
}

async function VesselDetailContent({ params }: EditarEmbarcacionPageProps) {
  await requireRole("SUPERADMIN");

  const { id } = await params;
  const parsedId = uuidSchema.safeParse(id);
  if (!parsedId.success) {
    notFound();
  }

  const vesselRepo = new PrismaVesselRepository(prisma);
  const statusRepo = new PrismaVesselStatusRepository(prisma);
  const getVesselHistory = createGetVesselHistory(statusRepo);

  const [vessel, usedCodes, history] = await Promise.all([
    vesselRepo.findById(parsedId.data),
    vesselRepo.listUsedCodes(),
    getVesselHistory(parsedId.data),
  ]);

  if (!vessel) {
    notFound();
  }

  const freeCodesByKind = {
    BOAT: nextFreeVesselCodes("BOAT", usedCodes),
    FERRY: nextFreeVesselCodes("FERRY", usedCodes),
  };

  const boundUpdateAction = updateVesselAction.bind(null, vessel.id);
  const vesselPhotoSrc = resolveDisplayPhotoSrc(
    vessel.photoUrl,
    `/api/superadmin/flota/${vessel.id}/foto`,
  );
  const plainInitialVessel = {
    id: vessel.id,
    code: vessel.code,
    name: vessel.name,
    kind: vessel.kind,
    registration: vessel.registration,
    color: vessel.color,
    photoUrl: vessel.photoUrl,
    passengerCapacity: vessel.passengerCapacity,
    vehicleCapacities: vessel.vehicleCapacities,
  };

  return (
    <div className="space-y-6">
      <header className="flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-center gap-3.5">
          {vesselPhotoSrc ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img
              src={vesselPhotoSrc}
              alt={vessel.name}
              className="border-line size-14 shrink-0 rounded-2xl border object-cover"
            />
          ) : (
            <VesselIcon kind={vessel.kind} color={vessel.color} size="lg" variant="badge" />
          )}
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <span className="bg-surface text-ink border-line rounded-md border px-2 py-0.5 font-mono text-xs font-bold">
                {vessel.code}
              </span>
              <span
                className={`inline-flex rounded-full px-2.5 py-0.5 text-xs font-bold ${STATUS_STYLES[vessel.status]}`}
              >
                {STATUS_LABELS[vessel.status]}
              </span>
              {vessel.inUseByName ? (
                <span className="bg-brand/10 text-brand inline-flex rounded-full px-2.5 py-0.5 text-xs font-bold">
                  En uso por {vessel.inUseByName}
                </span>
              ) : null}
            </div>
            <h1 className="font-heading text-ink mt-1 text-2xl font-bold tracking-tight sm:text-3xl">
              {vessel.name}
            </h1>
          </div>
        </div>

        <Link
          href="/superadmin/flota"
          className="border-line-strong text-ink hover:bg-surface inline-flex min-h-10 items-center rounded-xl border bg-white px-4 text-sm font-semibold"
        >
          ← Volver a flota
        </Link>
      </header>

      <div className="grid items-start gap-6 lg:grid-cols-12">
        <div className="lg:col-span-7">
          <VesselForm
            mode="edit"
            initialVessel={plainInitialVessel}
            freeCodesByKind={freeCodesByKind}
            action={boundUpdateAction}
          />
        </div>

        <div className="space-y-6 lg:col-span-5">
          <VesselStatusForm
            vesselId={vessel.id}
            currentStatus={vessel.status}
            inTransit={vessel.activeDepartureStatus === "IN_TRANSIT"}
          />

          <section
            aria-label="Historial de estados"
            className="border-line space-y-4 rounded-2xl border bg-white p-5 shadow-xs"
          >
            <div>
              <h2 className="font-heading text-ink text-lg font-bold">Historial de estados</h2>
              <p className="text-ink-muted text-xs">
                Registro de cambios de estado, responsable, motivo y fecha.
              </p>
            </div>

            {history.statusHistory.length === 0 ? (
              <p className="text-ink-muted text-sm">
                Aún no hay cambios de estado registrados para esta embarcación.
              </p>
            ) : (
              <ul className="divide-line divide-y">
                {history.statusHistory.map((entry) => (
                  <li key={entry.id} className="space-y-1.5 py-3 first:pt-0 last:pb-0">
                    <div className="flex flex-wrap items-center gap-1.5 text-xs">
                      <span
                        className={`inline-flex rounded-full px-2 py-0.5 font-bold ${STATUS_STYLES[entry.fromStatus]}`}
                      >
                        {STATUS_LABELS[entry.fromStatus]}
                      </span>
                      <span className="text-ink-muted font-bold" aria-hidden="true">
                        →
                      </span>
                      <span
                        className={`inline-flex rounded-full px-2 py-0.5 font-bold ${STATUS_STYLES[entry.toStatus]}`}
                      >
                        {STATUS_LABELS[entry.toStatus]}
                      </span>
                    </div>
                    <p className="text-ink text-sm">«{entry.reason}»</p>
                    <p className="text-ink-muted text-xs">
                      {dateTimeFormatter.format(new Date(entry.changedAt))} ·{" "}
                      {entry.changedByName ?? entry.changedById}
                    </p>
                  </li>
                ))}
              </ul>
            )}
          </section>
        </div>
      </div>
    </div>
  );
}

export default function EditarEmbarcacionPage({ params }: EditarEmbarcacionPageProps) {
  return (
    <main className="mx-auto w-full max-w-6xl px-4 py-6 sm:px-6">
      <Suspense
        fallback={
          <SkeletonRegion label="Cargando embarcación…" className="space-y-6">
            <SkeletonHeader showBack={false} hasSubtitle={false} />
            <div className="grid gap-6 lg:grid-cols-12">
              <div className="lg:col-span-7">
                <SkeletonForm fields={6} />
              </div>
              <div className="space-y-4 lg:col-span-5">
                <SkeletonCard lines={4} hasAction />
                <SkeletonCard lines={3} />
              </div>
            </div>
          </SkeletonRegion>
        }
      >
        <VesselDetailContent params={params} />
      </Suspense>
    </main>
  );
}
