import { Plus, Search } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";

import {
  SkeletonForm,
  SkeletonHeader,
  SkeletonRegion,
  SkeletonTable,
} from "@/components/ui/skeleton";
import { areaLabel } from "@/domain/auth/staff-area";
import {
  EFFECTIVE_STAFF_STATUSES,
  effectiveStaffStatus,
  hasLoginLockout,
  STAFF_ROLES,
} from "@/domain/staff/staff-rules";
import { requireRole } from "@/lib/auth/require-role";
import { listDocks, listStaff } from "@/lib/superadmin/staff";

import { EFFECTIVE_STATUS_LABEL, formatRecentDateTime, ROLE_LABEL } from "../labels";
import { NewStaffForm } from "./nuevo/new-staff-form";
import { StaffTable, type StaffRowView } from "./staff-table";

export const metadata: Metadata = { title: "Cuentas del personal | Superadministrador" };

const selectClass =
  "border-line-strong text-ink focus:border-super h-10 rounded-[10px] border bg-white px-3 text-sm outline-none";

/** Lista de cuentas del personal + panel lateral «Crear cuenta» (RF-116 a RF-119). */
export default function StaffListPage({ searchParams }: PageProps<"/superadmin/personal">) {
  return (
    <Suspense
      fallback={
        <main className="mx-auto w-full max-w-[1360px] px-4 py-6 sm:px-6">
          <SkeletonRegion label="Cargando cuentas del personal…" className="space-y-6">
            <SkeletonHeader showBack={false} hasSubtitle={false} />
            <div className="grid gap-5 lg:grid-cols-[1fr_380px]">
              <SkeletonTable rows={5} cols={5} showFilters />
              <SkeletonForm fields={4} />
            </div>
          </SkeletonRegion>
        </main>
      }
    >
      <StaffList searchParams={searchParams} />
    </Suspense>
  );
}

async function StaffList({
  searchParams,
}: Pick<PageProps<"/superadmin/personal">, "searchParams">) {
  await requireRole("SUPERADMIN");
  const rawParams = await searchParams;
  const rawQuery = {
    role: rawParams.role,
    status: rawParams.status,
    effectiveStatus: rawParams.estado,
    search: rawParams.q,
  };

  const [{ filter, accounts }, docks] = await Promise.all([listStaff(rawQuery), listDocks()]);
  const now = new Date();

  const rows: StaffRowView[] = accounts.map((account) => {
    const eff = effectiveStaffStatus(account, now);
    const locked = hasLoginLockout(account, now);
    const roleLabel =
      account.role === "ADMIN"
        ? [
            "Administrador",
            account.dockName,
            areaLabel(account.vesselScope),
          ]
            .filter(Boolean)
            .join(" · ")
        : ROLE_LABEL[account.role];

    let lastAccessLabel = account.lastLoginAt
      ? formatRecentDateTime(account.lastLoginAt, now)
      : "—";
    if (eff === "LOCKED" || account.failedLoginAttempts > 0) {
      const attempts = account.failedLoginAttempts > 0 ? account.failedLoginAttempts : 5;
      const attemptText = `${attempts} ${attempts === 1 ? "intento fallido" : "intentos fallidos"}`;
      lastAccessLabel = account.lastLoginAt
        ? `${formatRecentDateTime(account.lastLoginAt, now)} (${attemptText})`
        : attemptText;
    }

    return {
      id: account.id,
      fullName: account.fullName,
      email: account.email,
      role: account.role,
      roleLabel,
      effectiveStatus: eff,
      canUnlock: locked,
      isInactive: account.status === "INACTIVE",
      lastAccessLabel,
    };
  });

  const hasFilters = !!(filter.role || filter.status || filter.effectiveStatus || filter.search);

  return (
    <main className="mx-auto flex w-full max-w-[1360px] flex-col gap-5 px-4 py-6 sm:px-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="font-heading text-ink text-[28px] font-bold tracking-tight">
            Cuentas del personal
          </h1>
          <p className="text-ink-muted text-sm">
            Administradores de muelle y choferes ({rows.length}). Nunca se muestran pasajeros ni
            otros superadministradores.
          </p>
        </div>
        <Link
          href="/superadmin/personal/nuevo"
          className="border-line-strong text-super hover:bg-super-soft inline-flex min-h-10 items-center gap-1.5 rounded-xl border bg-white px-3.5 text-sm font-bold transition-colors"
        >
          <Plus className="size-4" aria-hidden="true" />+ Nueva cuenta
        </Link>
      </div>

      <div className="flex flex-wrap items-start gap-5">
        {/* Tabla y filtros */}
        <section
          aria-label="Cuentas"
          className="border-line flex min-w-0 flex-[999_1_640px] flex-col gap-4 rounded-[18px] border bg-white p-5 shadow-xs"
        >
          <form method="GET" className="flex flex-wrap items-end gap-3">
            <div className="min-w-[210px] flex-1">
              <label htmlFor="filter-q" className="text-ink-muted mb-1 block text-xs font-bold">
                Buscar por nombre o correo
              </label>
              <div className="relative flex items-center">
                <Search
                  className="text-ink-muted pointer-events-none absolute left-3 size-4"
                  aria-hidden="true"
                />
                <input
                  id="filter-q"
                  name="q"
                  type="search"
                  maxLength={120}
                  defaultValue={filter.search ?? ""}
                  placeholder="Ej. Laura, chofer@…"
                  className="border-line-strong text-ink focus:border-super h-10 w-full rounded-[10px] border bg-white pr-3 pl-9 text-sm outline-none"
                />
              </div>
            </div>

            <div className="flex flex-col gap-1">
              <label htmlFor="filter-role" className="text-ink-muted text-xs font-bold">
                Rol
              </label>
              <select
                id="filter-role"
                name="role"
                defaultValue={filter.role ?? ""}
                className={selectClass}
              >
                <option value="">Todos</option>
                {STAFF_ROLES.map((role) => (
                  <option key={role} value={role}>
                    {ROLE_LABEL[role]}
                  </option>
                ))}
              </select>
            </div>

            <div className="flex flex-col gap-1">
              <label htmlFor="filter-estado" className="text-ink-muted text-xs font-bold">
                Estado
              </label>
              <select
                id="filter-estado"
                name="estado"
                defaultValue={filter.effectiveStatus ?? ""}
                className={selectClass}
              >
                <option value="">Todos</option>
                {EFFECTIVE_STAFF_STATUSES.map((status) => (
                  <option key={status} value={status}>
                    {EFFECTIVE_STATUS_LABEL[status]}
                  </option>
                ))}
              </select>
            </div>

            <button
              type="submit"
              className="pressable bg-super hover:bg-super-hover h-10 cursor-pointer rounded-[10px] px-4 text-sm font-bold text-white"
            >
              Filtrar
            </button>

            {hasFilters && (
              <Link
                href="/superadmin/personal"
                className="text-super inline-flex h-10 items-center px-2 text-sm font-bold underline underline-offset-4"
              >
                Quitar filtros
              </Link>
            )}
          </form>

          <StaffTable rows={rows} />
        </section>

        {/* Panel lateral Crear cuenta */}
        <aside
          aria-label="Crear cuenta"
          className="border-line flex min-w-0 flex-[1_1_360px] flex-col gap-3 rounded-[18px] border bg-white p-5 shadow-xs"
        >
          <div>
            <h2 className="font-heading text-ink text-[22px] font-bold">Crear cuenta</h2>
            <p className="text-ink-muted mt-0.5 text-sm">
              No hay registro público para el personal: solo tú creas estas cuentas.
            </p>
          </div>
          <NewStaffForm docks={docks} idPrefix="panel" />
        </aside>
      </div>
    </main>
  );
}
