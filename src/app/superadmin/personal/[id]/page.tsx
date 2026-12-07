import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";

import { SkeletonCard, SkeletonHeader, SkeletonRegion } from "@/components/ui/skeleton";
import { areaLabel } from "@/domain/auth/staff-area";
import { DomainError } from "@/domain/shared/domain-error";
import { effectiveStaffStatus, hasLoginLockout } from "@/domain/staff/staff-rules";
import { requireRole } from "@/lib/auth/require-role";
import { getStaffAccount } from "@/lib/superadmin/staff";

import {
  EFFECTIVE_STATUS_LABEL,
  EFFECTIVE_STATUS_STYLE,
  formatDateTime,
  ROLE_LABEL,
} from "../../labels";
import { StaffActions } from "./staff-actions";

export const metadata: Metadata = { title: "Cuenta del personal | Superadministrador" };

/** Detalle de un administrador o chofer con sus acciones (RF-118, RF-119). */
export default function StaffDetailPage({ params }: PageProps<"/superadmin/personal/[id]">) {
  return (
    <Suspense
      fallback={
        <main className="mx-auto w-full max-w-2xl px-4 py-8">
          <SkeletonRegion label="Cargando detalle de cuenta…" className="space-y-6">
            <SkeletonHeader />
            <SkeletonCard lines={4} />
            <SkeletonCard lines={2} hasAction />
          </SkeletonRegion>
        </main>
      }
    >
      <StaffDetail params={params} />
    </Suspense>
  );
}

async function StaffDetail({ params }: Pick<PageProps<"/superadmin/personal/[id]">, "params">) {
  await requireRole("SUPERADMIN");
  const { id } = await params;
  const account = await getStaffAccount(id).catch((error: unknown) => {
    // Id inválido, de otro rol (superadmin, pasajero) o inexistente: no se revela cuál.
    if (error instanceof DomainError && error.code === "STAFF_NOT_FOUND") notFound();
    throw error;
  });
  const now = new Date();
  const eff = effectiveStaffStatus(account, now);
  const locked = !!account.lockedUntil && account.lockedUntil > now;

  const rows: [string, string][] = [
    ["Correo", account.email],
    ["Celular", account.phone ?? "—"],
    ["Rol", ROLE_LABEL[account.role]],
    ["Muelle", account.dockName ?? "—"],
    ...(account.role === "ADMIN"
      ? ([["Área", areaLabel(account.vesselScope)]] as [string, string][])
      : []),
    ["Último acceso", account.lastLoginAt ? formatDateTime(account.lastLoginAt) : "—"],
    ["Alta", formatDateTime(account.createdAt)],
    ["Intentos fallidos", String(account.failedLoginAttempts)],
  ];
  if (locked) rows.push(["Bloqueada hasta", formatDateTime(account.lockedUntil!)]);

  return (
    <main className="mx-auto flex w-full max-w-2xl flex-col gap-6 px-4 py-8">
      <Link
        href="/superadmin/personal"
        className="text-super text-sm font-bold underline underline-offset-4"
      >
        ← Volver a Cuentas del personal
      </Link>

      <div className="flex flex-col gap-2">
        <h1 className="font-heading text-ink text-3xl font-bold">{account.fullName}</h1>
        <div className="flex flex-wrap gap-2">
          <span
            className={`rounded-full px-3 py-1 text-xs font-bold ${EFFECTIVE_STATUS_STYLE[eff]}`}
          >
            {EFFECTIVE_STATUS_LABEL[eff]}
          </span>
        </div>
      </div>

      <dl className="border-line grid grid-cols-[auto_1fr] gap-x-6 gap-y-2.5 rounded-2xl border bg-white p-5 text-sm shadow-xs">
        {rows.map(([label, value]) => (
          <div key={label} className="contents">
            <dt className="text-ink-muted font-bold">{label}</dt>
            <dd className="text-ink break-all tabular-nums">{value}</dd>
          </div>
        ))}
      </dl>

      <StaffActions
        staffId={account.id}
        email={account.email}
        role={account.role}
        vesselScope={account.vesselScope}
        status={account.status}
        canUnlock={hasLoginLockout(account, now)}
      />
    </main>
  );
}
