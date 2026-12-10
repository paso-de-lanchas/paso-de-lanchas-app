import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Suspense } from "react";

import { createGetDayDetail } from "@/application/reports/day-detail";
import { DayDetailView } from "@/components/reports/day-detail-view";
import {
  SkeletonCard,
  SkeletonHeader,
  SkeletonRegion,
  SkeletonTable,
} from "@/components/ui/skeleton";
import { DomainError } from "@/domain/shared/domain-error";
import { prisma } from "@/infrastructure/db/prisma";
import { PrismaDayDetailRepository } from "@/infrastructure/reports/prisma-day-detail-repository";
import { getCurrentStaffPost } from "@/lib/auth/auth";
import { requireRole } from "@/lib/auth/require-role";

export const metadata: Metadata = { title: "Detalle del día | Ingresos | Administración" };

interface AdminDayDetailPageProps {
  params: Promise<{ fecha: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}

async function AdminDayDetailContent({ params, searchParams }: AdminDayDetailPageProps) {
  const user = await requireRole("ADMIN");
  const [{ fecha }, rawSearch, post] = await Promise.all([
    params,
    searchParams,
    getCurrentStaffPost(user.id),
  ]);

  if (!post.dockId) {
    return (
      <main className="mx-auto flex w-full max-w-6xl flex-1 flex-col gap-4 px-4 py-6 sm:px-6">
        <p
          role="alert"
          className="border-danger-ink/30 bg-danger-bg text-danger-ink rounded-2xl border p-4 text-sm font-bold"
        >
          Tu cuenta no tiene un muelle asignado. Pide al superadministrador que te asigne uno.
        </p>
      </main>
    );
  }

  const getDayDetail = createGetDayDetail(new PrismaDayDetailRepository(prisma));

  let detail: Awaited<ReturnType<typeof getDayDetail>>;
  try {
    detail = await getDayDetail(fecha, rawSearch, {
      role: "ADMIN",
      dockId: post.dockId,
      area: post.area,
    });
  } catch (error) {
    if (error instanceof DomainError && error.code === "INVALID_DATE") {
      notFound();
    }
    throw error;
  }

  return (
    <main className="mx-auto flex w-full max-w-6xl flex-1 flex-col px-4 py-6 sm:px-6">
      <DayDetailView
        detail={detail}
        basePath={`/admin/ingresos/${detail.dateKey}`}
        backHref="/admin/ingresos"
        backLabel="Volver a Ingresos por día"
        csvBasePath={`/api/admin/ingresos/${detail.dateKey}/export.csv`}
      />
    </main>
  );
}

export default function AdminDayDetailPage(props: AdminDayDetailPageProps) {
  return (
    <Suspense
      fallback={
        <main className="mx-auto flex w-full max-w-6xl flex-1 flex-col px-4 py-6 sm:px-6">
          <SkeletonRegion label="Cargando detalle del día…" className="space-y-5">
            <SkeletonHeader />
            <div className="grid gap-4 sm:grid-cols-3">
              <SkeletonCard lines={2} />
              <SkeletonCard lines={2} />
              <SkeletonCard lines={2} />
            </div>
            <SkeletonTable rows={6} cols={6} showFilters />
          </SkeletonRegion>
        </main>
      }
    >
      <AdminDayDetailContent {...props} />
    </Suspense>
  );
}
