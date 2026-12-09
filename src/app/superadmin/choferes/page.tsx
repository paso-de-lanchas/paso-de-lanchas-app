import { Search, Ship } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";

import { createListDrivers } from "@/application/drivers/list-drivers";
import { ScrollTable } from "@/components/ui/scroll-table";
import {
  SkeletonCard,
  SkeletonHeader,
  SkeletonRegion,
  SkeletonTable,
} from "@/components/ui/skeleton";
import { resolveDisplayPhotoSrc } from "@/domain/files/image-validation";
import { PrismaDriverRepository } from "@/infrastructure/drivers/prisma-driver.repository";
import { requireRole } from "@/lib/auth/require-role";

export const metadata: Metadata = { title: "Choferes | Superadministrador" };

interface ChoferesPageProps {
  searchParams: Promise<{ q?: string }>;
}

const ACCOUNT_STATUS_LABELS: Record<string, string> = {
  ACTIVE: "Activa",
  BLOCKED: "Bloqueada",
  PENDING_VERIFICATION: "Pendiente",
  INACTIVE: "Inactiva",
};

const ACCOUNT_STATUS_STYLES: Record<string, string> = {
  ACTIVE: "bg-success-bg text-success-ink",
  BLOCKED: "bg-danger-bg text-danger-ink",
  PENDING_VERIFICATION: "bg-warning-bg text-warning-ink",
  INACTIVE: "bg-slate-200 text-slate-800",
};

function getInitials(fullName: string): string {
  const parts = fullName.trim().split(/\s+/);
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0] ?? ""}${parts[1][0] ?? ""}`.toUpperCase();
}

async function DriversListContent({ searchParams }: ChoferesPageProps) {
  await requireRole("SUPERADMIN");

  const params = await searchParams;
  const query = params.q?.trim() ?? "";

  const listDrivers = createListDrivers(new PrismaDriverRepository());
  const drivers = await listDrivers(query || undefined);

  const inTransitCount = drivers.filter((d) => d.inTransitNow).length;
  const assignedCount = drivers.filter((d) => d.activeAssignments.length > 0).length;
  const totalTripsToday = drivers.reduce((acc, d) => acc + (d.tripsToday ?? 0), 0);

  return (
    <div className="space-y-6">
      <header className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="text-brand-accent text-xs font-bold tracking-wider uppercase">
            Gestión de choferes
          </p>
          <h1 className="font-heading text-ink mt-0.5 text-2xl font-bold tracking-tight sm:text-3xl">
            Choferes ({drivers.length})
          </h1>
          <p className="text-ink-muted mt-0.5 text-sm">
            Las cuentas de chofer las crea el superadministrador. Aquí editas sus datos y los
            asignas a embarcaciones activas.
          </p>
        </div>

        <Link
          href="/superadmin/flota"
          className="border-line-strong text-ink hover:bg-surface inline-flex min-h-10 items-center gap-2 rounded-xl border bg-white px-4 text-sm font-bold"
        >
          <Ship className="size-4" aria-hidden="true" />
          Ver flota
        </Link>
      </header>

      {/* KPIs */}
      <section aria-label="Resumen de choferes" className="grid gap-3 sm:grid-cols-3">
        <div className="border-line rounded-2xl border bg-white p-4 shadow-xs">
          <p className="text-ink-muted text-xs font-semibold">En viaje ahora</p>
          <p className="font-heading text-brand-accent mt-1 text-3xl font-bold tabular-nums">
            {inTransitCount}
          </p>
        </div>
        <div className="border-line rounded-2xl border bg-white p-4 shadow-xs">
          <p className="text-ink-muted text-xs font-semibold">Con embarcación asignada</p>
          <p className="font-heading text-ink mt-1 text-3xl font-bold tabular-nums">
            {assignedCount}
          </p>
        </div>
        <div className="border-line rounded-2xl border bg-white p-4 shadow-xs">
          <p className="text-ink-muted text-xs font-semibold">Viajes hoy</p>
          <p className="font-heading text-ink mt-1 text-3xl font-bold tabular-nums">
            {totalTripsToday}
          </p>
        </div>
      </section>

      {/* Buscador */}
      <form
        method="GET"
        className="border-line flex flex-wrap items-end gap-3 rounded-2xl border bg-white p-4 shadow-xs"
      >
        <div className="min-w-[240px] flex-1">
          <label htmlFor="q" className="text-ink mb-1 block text-xs font-bold">
            Buscar por nombre, correo o teléfono
          </label>
          <div className="relative flex items-center">
            <Search
              className="text-ink-muted pointer-events-none absolute left-3 size-4"
              aria-hidden="true"
            />
            <input
              id="q"
              name="q"
              type="search"
              defaultValue={query}
              placeholder="Ej. Carlos, chofer@…, 921…"
              className="border-line-strong text-ink focus:border-brand min-h-10 w-full rounded-xl border bg-white pr-3 pl-9 text-sm outline-none"
            />
          </div>
        </div>

        <button
          type="submit"
          className="pressable bg-brand hover:bg-brand-hover min-h-10 cursor-pointer rounded-xl px-4 text-sm font-bold text-white"
        >
          Buscar
        </button>

        {query ? (
          <Link
            href="/superadmin/choferes"
            className="border-line-strong text-ink hover:bg-surface inline-flex min-h-10 items-center rounded-xl border bg-white px-4 text-sm font-semibold"
          >
            Limpiar
          </Link>
        ) : null}
      </form>

      {drivers.length === 0 ? (
        <div className="border-line text-ink-muted rounded-2xl border bg-white p-8 text-center text-sm shadow-xs">
          No se encontraron choferes con ese criterio.
        </div>
      ) : (
        <section
          aria-label="Lista de choferes"
          className="border-line overflow-hidden rounded-2xl border bg-white shadow-xs"
        >
          <ScrollTable label="Tabla de choferes">
            <table className="w-full min-w-[760px] border-collapse text-left text-sm">
              <thead>
                <tr className="border-line bg-surface text-ink-muted border-b text-xs font-bold uppercase">
                  <th className="px-4 py-3">Chofer</th>
                  <th className="px-4 py-3">Embarcación asignada</th>
                  <th className="px-4 py-3">Operación hoy</th>
                  <th className="px-4 py-3">Cuenta</th>
                  <th className="px-4 py-3 text-right">Acciones</th>
                </tr>
              </thead>
              <tbody className="divide-line divide-y">
                {drivers.map((driver) => {
                  const tripsToday = driver.tripsToday ?? 0;
                  const photoSrc = resolveDisplayPhotoSrc(
                    driver.photoUrl,
                    `/api/superadmin/choferes/${driver.id}/foto`,
                  );
                  return (
                    <tr key={driver.id} className="hover:bg-surface/40">
                      <td className="px-4 py-3">
                        <div className="flex items-center gap-3">
                          {photoSrc ? (
                            // eslint-disable-next-line @next/next/no-img-element
                            <img
                              src={photoSrc}
                              alt={driver.fullName}
                              className="border-line size-10 shrink-0 rounded-full border object-cover"
                            />
                          ) : (
                            <span
                              aria-hidden="true"
                              className="bg-brand flex size-10 shrink-0 items-center justify-center rounded-full text-xs font-bold text-white"
                            >
                              {getInitials(driver.fullName)}
                            </span>
                          )}
                          <div className="min-w-0">
                            <p className="text-ink truncate font-bold">{driver.fullName}</p>
                            <p className="text-ink-muted truncate text-xs">
                              {driver.phone ? `Tel. ${driver.phone} · ` : ""}
                              {driver.email}
                            </p>
                          </div>
                        </div>
                      </td>
                      <td className="px-4 py-3 text-xs">
                        {driver.activeAssignments.length === 0 ? (
                          <span className="bg-warning-bg text-warning-ink inline-flex rounded-full px-2.5 py-0.5 font-bold">
                            Sin asignar
                          </span>
                        ) : (
                          <div className="flex flex-wrap gap-1.5">
                            {driver.activeAssignments.map((a) => (
                              <span
                                key={a.id}
                                className={`inline-flex items-center gap-1.5 rounded-lg border px-2 py-0.5 font-semibold ${
                                  a.inUse
                                    ? "border-brand/40 bg-brand/10 text-brand"
                                    : "bg-surface text-ink border-line"
                                }`}
                              >
                                <span>
                                  {a.vesselCode} · {a.vesselName}
                                </span>
                                {a.inUse ? (
                                  <span className="bg-brand rounded-full px-1.5 py-0.25 text-[10px] font-bold text-white">
                                    En uso por {driver.fullName}
                                  </span>
                                ) : null}
                              </span>
                            ))}
                          </div>
                        )}
                      </td>
                      <td className="px-4 py-3">
                        <div className="flex flex-wrap items-center gap-2">
                          {driver.inTransitNow ? (
                            <span className="bg-brand-accent inline-flex rounded-full px-2.5 py-0.5 text-xs font-bold text-white">
                              En viaje
                            </span>
                          ) : (
                            <span className="bg-surface text-ink-muted inline-flex rounded-full px-2.5 py-0.5 text-xs font-semibold">
                              Disponible
                            </span>
                          )}
                          <span className="text-ink text-xs font-semibold tabular-nums">
                            {tripsToday} {tripsToday === 1 ? "viaje hoy" : "viajes hoy"}
                          </span>
                        </div>
                      </td>
                      <td className="px-4 py-3">
                        <span
                          className={`inline-flex rounded-full px-2.5 py-1 text-xs font-bold ${ACCOUNT_STATUS_STYLES[driver.status] ?? "bg-surface text-ink"}`}
                        >
                          {ACCOUNT_STATUS_LABELS[driver.status] ?? driver.status}
                        </span>
                      </td>
                      <td className="px-4 py-3 text-right">
                        <Link
                          href={`/superadmin/choferes/${driver.id}`}
                          className="border-line-strong text-brand hover:bg-surface inline-flex min-h-9 items-center rounded-xl border bg-white px-3 text-xs font-bold"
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

export default function ChoferesPage({ searchParams }: ChoferesPageProps) {
  return (
    <main className="mx-auto w-full max-w-6xl px-4 py-6 sm:px-6">
      <Suspense
        fallback={
          <SkeletonRegion label="Cargando choferes…" className="space-y-6">
            <SkeletonHeader showBack={false} hasSubtitle={false} />
            <div className="grid gap-3 sm:grid-cols-3">
              <SkeletonCard lines={1} />
              <SkeletonCard lines={1} />
              <SkeletonCard lines={1} />
            </div>
            <SkeletonTable rows={5} cols={5} showFilters />
          </SkeletonRegion>
        }
      >
        <DriversListContent searchParams={searchParams} />
      </Suspense>
    </main>
  );
}
