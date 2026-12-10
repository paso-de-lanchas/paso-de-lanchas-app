import type { Metadata } from "next";
import { Suspense } from "react";

import { createListAdminIncomeDays } from "@/application/reports/day-detail";
import { DayIncomeTable } from "@/components/reports/day-income-table";
import {
  SkeletonCard,
  SkeletonHeader,
  SkeletonRegion,
  SkeletonTable,
} from "@/components/ui/skeleton";
import { areaLabel } from "@/domain/auth/staff-area";
import { prisma } from "@/infrastructure/db/prisma";
import { PrismaDayDetailRepository } from "@/infrastructure/reports/prisma-day-detail-repository";
import { getCurrentStaffPost } from "@/lib/auth/auth";
import { requireRole } from "@/lib/auth/require-role";

export const metadata: Metadata = { title: "Ingresos por día | Administración" };

const currency = new Intl.NumberFormat("es-MX", { style: "currency", currency: "MXN" });
const formatPesos = (cents: number) => currency.format(cents / 100);

async function AdminIngresosContent() {
  const user = await requireRole("ADMIN");
  const post = await getCurrentStaffPost(user.id);

  if (!post.dockId) {
    return (
      <main className="mx-auto flex w-full max-w-6xl flex-1 flex-col gap-4 px-4 py-6 sm:px-6">
        <header>
          <h1 className="font-heading text-ink text-2xl font-bold tracking-tight sm:text-3xl">
            Ingresos por día
          </h1>
        </header>
        <p
          role="alert"
          className="border-danger-ink/30 bg-danger-bg text-danger-ink rounded-2xl border p-4 text-sm font-bold"
        >
          Tu cuenta no tiene un muelle asignado. Pide al superadministrador que te asigne uno.
        </p>
      </main>
    );
  }

  const listDays = createListAdminIncomeDays(new PrismaDayDetailRepository(prisma));
  const data = await listDays({ dockId: post.dockId, area: post.area });

  const tableRows = data.days.map((d) => ({
    dateKey: d.dateKey,
    label: d.label,
    ticketsSold: d.ticketsSold,
    grossRevenueCents: d.grossRevenueCents,
    refundsCents: d.refundsCents,
    balanceRefundsCents: d.balanceRefundsCents,
    cashRefundsCents: d.cashRefundsCents,
    netRevenueCents: d.netRevenueCents,
    topUpsCents: d.cashTopUpCents,
  }));

  return (
    <main className="mx-auto flex w-full max-w-6xl flex-1 flex-col gap-5 px-4 py-6 sm:px-6">
      <header>
        <p className="text-brand-accent text-xs font-bold tracking-wider uppercase">
          Análisis · Muelle {data.scope.dockName}
          {data.scope.area ? ` · ${areaLabel(data.scope.area)}` : ""}
        </p>
        <h1 className="font-heading text-ink mt-0.5 text-2xl font-bold tracking-tight sm:text-3xl">
          Ingresos por día
        </h1>
        <p className="text-ink-muted mt-0.5 text-sm">
          Últimos {data.range.daysCount} días ({data.range.fromDateKey} a {data.range.toDateKey} ·
          hora de México). Haz clic en cualquier día para ver el detalle de cada compra y recarga en
          efectivo.
        </p>
      </header>

      <section
        aria-label="Resumen de los últimos 31 días"
        className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4"
      >
        <div className="border-line rounded-2xl border bg-white p-4 shadow-xs">
          <p className="text-ink-muted text-xs font-semibold">Boletos vendidos</p>
          <p className="font-heading text-ink mt-1 text-3xl font-bold tabular-nums">
            {data.totals.ticketsSold.toLocaleString("es-MX")}
          </p>
        </div>

        <div className="border-line rounded-2xl border bg-white p-4 shadow-xs">
          <p className="text-ink-muted text-xs font-semibold">Ingreso bruto</p>
          <p className="font-heading text-ink mt-1 text-3xl font-bold tabular-nums">
            {formatPesos(data.totals.grossRevenueCents)}
          </p>
        </div>

        <div className="border-line rounded-2xl border bg-white p-4 shadow-xs">
          <p className="text-ink-muted text-xs font-semibold">Ingreso neto</p>
          <p className="font-heading text-brand mt-1 text-3xl font-bold tabular-nums">
            {formatPesos(data.totals.netRevenueCents)}
          </p>
          <p className="text-ink-muted mt-0.5 text-xs tabular-nums">
            Devoluciones −{formatPesos(data.totals.refundsCents)}
          </p>
        </div>

        <div className="border-line rounded-2xl border bg-white p-4 shadow-xs">
          <p className="text-ink-muted text-xs font-semibold">Recargas en efectivo</p>
          <p className="font-heading text-ink mt-1 text-3xl font-bold tabular-nums">
            {formatPesos(data.totals.cashTopUpCents)}
          </p>
          <p className="text-ink-muted mt-0.5 text-xs">Turnos de tu muelle</p>
        </div>
      </section>

      <section
        aria-label="Tabla de ingresos por día"
        className="border-line rounded-2xl border bg-white p-5 shadow-xs"
      >
        <h2 className="font-heading text-ink mb-3 text-lg font-bold">
          Ingreso por día (más reciente arriba)
        </h2>
        <DayIncomeTable
          rows={tableRows}
          hrefPrefix="/admin/ingresos"
          topUpsColumnLabel="Recargas en efectivo"
          tableLabel="Ingresos por día de tu muelle"
          emptyMessage="Sin compras ni recargas en efectivo registradas en los últimos 31 días."
        />
      </section>
    </main>
  );
}

export default function AdminIngresosPage() {
  return (
    <Suspense
      fallback={
        <main className="mx-auto flex w-full max-w-6xl flex-1 flex-col px-4 py-6 sm:px-6">
          <SkeletonRegion label="Cargando ingresos por día…" className="space-y-5">
            <SkeletonHeader showBack={false} />
            <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
              <SkeletonCard lines={2} />
              <SkeletonCard lines={2} />
              <SkeletonCard lines={2} />
              <SkeletonCard lines={2} />
            </div>
            <SkeletonTable rows={6} cols={6} />
          </SkeletonRegion>
        </main>
      }
    >
      <AdminIngresosContent />
    </Suspense>
  );
}
