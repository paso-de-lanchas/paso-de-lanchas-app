import { Plus } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";

import { createListVessels } from "@/application/fleet/list-vessels";
import type { VesselActiveDepartureStatus } from "@/application/fleet/vessel-ports";
import { VesselIcon } from "@/components/fleet/vessel-icon";
import { ScrollTable } from "@/components/ui/scroll-table";
import {
  SkeletonCard,
  SkeletonHeader,
  SkeletonRegion,
  SkeletonTable,
} from "@/components/ui/skeleton";
import { resolveDisplayPhotoSrc } from "@/domain/files/image-validation";
import {
  VESSEL_KINDS,
  VESSEL_STATUSES,
  type VesselKind,
  type VesselStatus,
} from "@/domain/fleet/vessel";
import { DEFAULT_VEHICLE_COLOR, vehicleColorFromName } from "@/domain/vehicles/vehicle-appearance";
import { prisma } from "@/infrastructure/db/prisma";
import { PrismaVesselRepository } from "@/infrastructure/fleet/prisma-vessel-repository";
import { requireRole } from "@/lib/auth/require-role";

export const metadata: Metadata = { title: "Flota | Superadministrador" };

const KIND_LABELS: Record<VesselKind, string> = {
  BOAT: "Lancha",
  FERRY: "Transbordador",
};

const STATUS_LABELS: Record<VesselStatus, string> = {
  ACTIVE: "Activa",
  MAINTENANCE: "En mantenimiento",
  SEIZED: "Embargada por el SAT",
  OUT_OF_SERVICE: "Fuera de servicio",
};

const STATUS_KPI_LABELS: Record<VesselStatus, string> = {
  ACTIVE: "Activas",
  MAINTENANCE: "En mantenimiento",
  SEIZED: "Embargadas por el SAT",
  OUT_OF_SERVICE: "Fuera de servicio",
};

const STATUS_STYLES: Record<VesselStatus, string> = {
  ACTIVE: "bg-success-bg text-success-ink",
  MAINTENANCE: "bg-warning-bg text-warning-ink",
  SEIZED: "bg-danger-bg text-danger-ink",
  OUT_OF_SERVICE: "bg-slate-200 text-slate-800",
};

const OPERATION_BADGE: Record<VesselActiveDepartureStatus, { label: string; style: string }> = {
  IN_TRANSIT: { label: "En tránsito", style: "bg-brand-accent text-white" },
  BOARDING: { label: "Abordando", style: "bg-success-bg text-success-ink" },
  BOARDING_CLOSED: { label: "Abordaje cerrado", style: "bg-warning-bg text-warning-ink" },
  QUEUED: { label: "En fila", style: "bg-surface text-ink border border-line" },
};

interface FlotaPageProps {
  searchParams: Promise<{ kind?: string; status?: string }>;
}

async function FlotaContent({ searchParams }: FlotaPageProps) {
  await requireRole("SUPERADMIN");

  const params = await searchParams;
  const kindFilter = VESSEL_KINDS.includes(params.kind as VesselKind)
    ? (params.kind as VesselKind)
    : undefined;
  const statusFilter = VESSEL_STATUSES.includes(params.status as VesselStatus)
    ? (params.status as VesselStatus)
    : undefined;

  const repo = new PrismaVesselRepository(prisma);
  const listVessels = createListVessels(repo);

  // Consultamos toda la flota para KPIs reales por estado y filtramos en memoria si aplica.
  const allVessels = await listVessels();
  const vessels = allVessels.filter((vessel) => {
    if (kindFilter && vessel.kind !== kindFilter) return false;
    if (statusFilter && vessel.status !== statusFilter) return false;
    return true;
  });

  const statusCounts = VESSEL_STATUSES.map((status) => ({
    status,
    label: STATUS_KPI_LABELS[status],
    count: allVessels.filter((v) => v.status === status).length,
  }));

  return (
    <div className="space-y-6">
      <header className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="text-brand-accent text-xs font-bold tracking-wider uppercase">
            Gestión de flota
          </p>
          <h1 className="font-heading text-ink mt-0.5 text-2xl font-bold tracking-tight sm:text-3xl">
            Flota ({vessels.length})
          </h1>
          <p className="text-ink-muted mt-0.5 text-sm">
            Al pasajero solo se le muestran las embarcaciones activas. Una embarcación fuera de
            estado activo no puede entrar a la fila ni iniciar viajes.
          </p>
        </div>

        <Link
          href="/superadmin/flota/nueva"
          className="pressable bg-brand-accent hover:bg-brand inline-flex min-h-11 items-center gap-2 rounded-xl px-4 text-sm font-bold text-white shadow-xs"
        >
          <Plus className="size-4" aria-hidden="true" />
          Registrar embarcación
        </Link>
      </header>

      {/* Contadores por estado */}
      <section
        aria-label="Resumen de flota por estado"
        className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4"
      >
        {statusCounts.map((item) => (
          <Link
            key={item.status}
            href={
              statusFilter === item.status
                ? kindFilter
                  ? `/superadmin/flota?kind=${kindFilter}`
                  : "/superadmin/flota"
                : `/superadmin/flota?status=${item.status}${kindFilter ? `&kind=${kindFilter}` : ""}`
            }
            className={`border-line hover:border-brand rounded-2xl border bg-white p-4 shadow-xs transition-colors ${
              statusFilter === item.status ? "ring-brand ring-2" : ""
            }`}
          >
            <p className="text-ink-muted text-xs font-semibold">{item.label}</p>
            <p className="font-heading text-ink mt-1 text-3xl font-bold tabular-nums">
              {item.count}
            </p>
          </Link>
        ))}
      </section>

      {/* Filtros */}
      <form
        method="GET"
        className="border-line flex flex-wrap items-end gap-3 rounded-2xl border bg-white p-4 shadow-xs"
      >
        <div>
          <label htmlFor="filter-kind" className="text-ink mb-1 block text-xs font-bold">
            Tipo
          </label>
          <select
            id="filter-kind"
            name="kind"
            defaultValue={kindFilter ?? ""}
            className="border-line-strong text-ink focus:border-brand min-h-10 rounded-xl border bg-white px-3 text-sm outline-none"
          >
            <option value="">Todos los tipos</option>
            <option value="BOAT">Lancha</option>
            <option value="FERRY">Transbordador</option>
          </select>
        </div>

        <div>
          <label htmlFor="filter-status" className="text-ink mb-1 block text-xs font-bold">
            Estado
          </label>
          <select
            id="filter-status"
            name="status"
            defaultValue={statusFilter ?? ""}
            className="border-line-strong text-ink focus:border-brand min-h-10 rounded-xl border bg-white px-3 text-sm outline-none"
          >
            <option value="">Todos los estados</option>
            {VESSEL_STATUSES.map((status) => (
              <option key={status} value={status}>
                {STATUS_LABELS[status]}
              </option>
            ))}
          </select>
        </div>

        <button
          type="submit"
          className="pressable bg-brand hover:bg-brand-hover min-h-10 cursor-pointer rounded-xl px-4 text-sm font-bold text-white"
        >
          Filtrar
        </button>

        {kindFilter || statusFilter ? (
          <Link
            href="/superadmin/flota"
            className="border-line-strong text-ink hover:bg-surface inline-flex min-h-10 items-center rounded-xl border bg-white px-4 text-sm font-semibold"
          >
            Limpiar filtros
          </Link>
        ) : null}
      </form>

      {vessels.length === 0 ? (
        <div className="border-line text-ink-muted rounded-2xl border bg-white p-8 text-center text-sm shadow-xs">
          No hay embarcaciones que coincidan con los filtros seleccionados.
        </div>
      ) : (
        <section
          aria-label="Lista de embarcaciones"
          className="border-line overflow-hidden rounded-2xl border bg-white shadow-xs"
        >
          <ScrollTable label="Tabla de embarcaciones">
            <table className="w-full min-w-[820px] border-collapse text-left text-sm">
              <thead>
                <tr className="border-line bg-surface text-ink-muted border-b text-xs font-bold uppercase">
                  <th className="px-4 py-3">Embarcación</th>
                  <th className="px-4 py-3">Tipo y color</th>
                  <th className="px-4 py-3">Capacidad</th>
                  <th className="px-4 py-3">Chofer y operación</th>
                  <th className="px-4 py-3">Estado</th>
                  <th className="px-4 py-3 text-right">Acciones</th>
                </tr>
              </thead>
              <tbody className="divide-line divide-y">
                {vessels.map((vessel) => {
                  const swatch = vehicleColorFromName(vessel.color ?? "") ?? DEFAULT_VEHICLE_COLOR;
                  const opBadge = vessel.activeDepartureStatus
                    ? OPERATION_BADGE[vessel.activeDepartureStatus]
                    : null;
                  const drivers = vessel.assignedDrivers ?? [];
                  const photoSrc = resolveDisplayPhotoSrc(
                    vessel.photoUrl,
                    `/api/superadmin/flota/${vessel.id}/foto`,
                  );

                  return (
                    <tr key={vessel.id} className="hover:bg-surface/40">
                      <td className="px-4 py-3">
                        <div className="flex items-center gap-3">
                          {photoSrc ? (
                            // eslint-disable-next-line @next/next/no-img-element
                            <img
                              src={photoSrc}
                              alt={vessel.name}
                              className="border-line size-10 shrink-0 rounded-xl border object-cover"
                            />
                          ) : (
                            <VesselIcon
                              kind={vessel.kind}
                              color={vessel.color}
                              size="sm"
                              variant="badge"
                            />
                          )}
                          <div className="min-w-0">
                            <div className="flex items-center gap-2">
                              <span className="bg-surface text-ink border-line rounded-md border px-1.5 py-0.5 font-mono text-xs font-bold">
                                {vessel.code}
                              </span>
                              <span className="text-ink truncate font-bold">{vessel.name}</span>
                            </div>
                            <p className="text-ink-muted mt-0.5 font-mono text-xs">
                              Matrícula {vessel.registration}
                            </p>
                          </div>
                        </div>
                      </td>
                      <td className="px-4 py-3">
                        <p className="text-ink font-semibold">{KIND_LABELS[vessel.kind]}</p>
                        <div className="text-ink-muted mt-0.5 flex items-center gap-1.5 text-xs">
                          <span
                            aria-hidden="true"
                            className="border-line-strong inline-block size-3 shrink-0 rounded-full border"
                            style={{ backgroundColor: swatch.hex }}
                          />
                          <span>{vessel.color?.trim() || "Sin color"}</span>
                        </div>
                      </td>
                      <td className="px-4 py-3 tabular-nums">
                        <p className="text-ink font-semibold">
                          {vessel.passengerCapacity} pasajeros
                        </p>
                        {vessel.kind === "FERRY" && vessel.vehicleCapacities.length > 0 ? (
                          <p className="text-ink-muted mt-0.5 text-xs">
                            {vessel.vehicleCapacities
                              .filter((vc) => vc.capacity > 0)
                              .map((vc) => `${vc.label}: ${vc.capacity}`)
                              .join(" · ") || "Sin vehículos configurados"}
                          </p>
                        ) : null}
                      </td>
                      <td className="px-4 py-3">
                        <p className="text-ink text-xs font-semibold">
                          {drivers.length > 0
                            ? drivers.map((d) => d.fullName).join(", ")
                            : "Sin chofer asignado"}
                        </p>
                        {vessel.inUseByName ? (
                          <span className="bg-brand/10 text-brand mt-1 inline-flex rounded-full px-2 py-0.5 text-[11px] font-bold">
                            En uso por {vessel.inUseByName}
                          </span>
                        ) : null}
                        {opBadge ? (
                          <span
                            className={`mt-1 inline-flex rounded-full px-2 py-0.5 text-[11px] font-bold ${opBadge.style}`}
                          >
                            {opBadge.label}
                          </span>
                        ) : (
                          <span className="text-ink-muted mt-0.5 block text-xs">En espera</span>
                        )}
                      </td>
                      <td className="px-4 py-3">
                        <span
                          className={`inline-flex rounded-full px-2.5 py-1 text-xs font-bold whitespace-nowrap ${STATUS_STYLES[vessel.status]}`}
                        >
                          {STATUS_LABELS[vessel.status]}
                        </span>
                      </td>
                      <td className="px-4 py-3 text-right">
                        <Link
                          href={`/superadmin/flota/${vessel.id}`}
                          className="border-line-strong text-brand hover:bg-surface inline-flex min-h-9 items-center rounded-xl border bg-white px-3 text-xs font-bold whitespace-nowrap"
                        >
                          Gestionar
                        </Link>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </ScrollTable>
        </section>
      )}
    </div>
  );
}

export default function FlotaPage({ searchParams }: FlotaPageProps) {
  return (
    <main className="mx-auto w-full max-w-6xl px-4 py-6 sm:px-6">
      <Suspense
        fallback={
          <SkeletonRegion label="Cargando flota…" className="space-y-6">
            <SkeletonHeader showBack={false} />
            <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
              <SkeletonCard lines={1} />
              <SkeletonCard lines={1} />
              <SkeletonCard lines={1} />
              <SkeletonCard lines={1} />
            </div>
            <SkeletonTable rows={6} cols={6} showFilters />
          </SkeletonRegion>
        }
      >
        <FlotaContent searchParams={searchParams} />
      </Suspense>
    </main>
  );
}
