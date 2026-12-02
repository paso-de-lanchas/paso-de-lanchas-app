import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { createListDrivers } from "@/application/drivers/list-drivers";
import { SkeletonHeader, SkeletonRegion, SkeletonTable } from "@/components/ui/skeleton";
import { PrismaDriverRepository } from "@/infrastructure/drivers/prisma-driver.repository";
import { requireRole } from "@/lib/auth/require-role";

export const metadata: Metadata = { title: "Choferes | Administrador" };

interface ChoferesPageProps {
  searchParams: Promise<{ q?: string }>;
}

const STATUS_LABELS: Record<string, string> = {
  ACTIVE: "Activo",
  SUSPENDED: "Suspendido",
  INACTIVE: "Inactivo",
};

async function DriversListContent({ searchParams }: ChoferesPageProps) {
  const params = await searchParams;
  const query = params.q?.trim() ?? "";

  const listDrivers = createListDrivers(new PrismaDriverRepository());
  const drivers = await listDrivers(query || undefined);

  return (
    <main className="mx-auto max-w-6xl space-y-6 px-4 py-8">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <p className="text-ink-muted text-xs font-semibold tracking-wider uppercase">
            Administración de choferes
          </p>
          <h1 className="font-heading text-ink text-2xl font-bold">Choferes ({drivers.length})</h1>
        </div>

        <Link
          href="/admin/flota"
          className="border-line text-ink hover:bg-surface rounded-xl border bg-white px-4 py-2 text-sm font-medium"
        >
          Ver flota
        </Link>
      </div>

      <form
        method="GET"
        className="border-line flex flex-wrap items-end gap-3 rounded-2xl border bg-white p-4 shadow-sm"
      >
        <div className="min-w-[220px] flex-1">
          <label htmlFor="q" className="text-ink-muted mb-1 block text-xs font-medium">
            Buscar por nombre, correo o teléfono
          </label>
          <input
            id="q"
            name="q"
            type="search"
            defaultValue={query}
            placeholder="Ej. Carlos, chofer@..., 921..."
            className="border-line text-ink w-full rounded-xl border bg-white px-3 py-2 text-sm"
          />
        </div>

        <button
          type="submit"
          className="bg-brand hover:bg-brand-accent rounded-xl px-4 py-2 text-sm font-semibold text-white"
        >
          Buscar
        </button>

        {query ? (
          <Link
            href="/admin/choferes"
            className="border-line text-ink hover:bg-surface rounded-xl border px-4 py-2 text-sm font-medium"
          >
            Limpiar
          </Link>
        ) : null}
      </form>

      {drivers.length === 0 ? (
        <div className="border-line text-ink-muted rounded-2xl border bg-white p-8 text-center text-sm">
          No se encontraron choferes con ese criterio.
        </div>
      ) : (
        <div className="border-line overflow-x-auto rounded-2xl border bg-white shadow-sm">
          <table className="w-full border-collapse text-left text-sm">
            <thead>
              <tr className="border-line bg-surface/70 text-ink-muted border-b text-xs uppercase">
                <th className="px-4 py-3 font-semibold">Chofer</th>
                <th className="px-4 py-3 font-semibold">Teléfono</th>
                <th className="px-4 py-3 font-semibold">Embarcaciones activas</th>
                <th className="px-4 py-3 font-semibold">Estado</th>
                <th className="px-4 py-3 text-right font-semibold">Acciones</th>
              </tr>
            </thead>
            <tbody className="divide-line divide-y">
              {drivers.map((driver) => (
                <tr key={driver.id} className="hover:bg-surface/40">
                  <td className="px-4 py-3">
                    <div className="text-ink font-semibold">{driver.fullName}</div>
                    <div className="text-ink-muted text-xs">{driver.email}</div>
                  </td>
                  <td className="text-ink px-4 py-3 text-xs">{driver.phone ?? "—"}</td>
                  <td className="px-4 py-3 text-xs">
                    {driver.activeAssignments.length === 0 ? (
                      <span className="text-ink-muted">Sin embarcación asignada</span>
                    ) : (
                      <div className="flex flex-wrap gap-1.5">
                        {driver.activeAssignments.map((a) => (
                          <span
                            key={a.id}
                            className="bg-surface text-ink border-line rounded-lg border px-2 py-0.5 font-medium"
                          >
                            {a.vesselCode} · {a.vesselName}
                          </span>
                        ))}
                      </div>
                    )}
                  </td>
                  <td className="px-4 py-3">
                    <span className="bg-surface text-ink rounded-full px-2.5 py-1 text-xs font-semibold">
                      {STATUS_LABELS[driver.status] ?? driver.status}
                    </span>
                  </td>
                  <td className="px-4 py-3 text-right">
                    <Link
                      href={`/admin/choferes/${driver.id}`}
                      className="border-line text-brand hover:bg-surface rounded-lg border px-3 py-1.5 text-xs font-semibold"
                    >
                      Gestionar
                    </Link>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </main>
  );
}

export default async function ChoferesPage({ searchParams }: ChoferesPageProps) {
  await requireRole("ADMIN", "SUPERADMIN");

  return (
    <Suspense
      fallback={
        <main className="mx-auto max-w-6xl px-4 py-8">
          <SkeletonRegion label="Cargando choferes…" className="space-y-6">
            <SkeletonHeader showBack={false} hasSubtitle={false} />
            <SkeletonTable rows={5} cols={5} showFilters />
          </SkeletonRegion>
        </main>
      }
    >
      <DriversListContent searchParams={searchParams} />
    </Suspense>
  );
}
