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
import { requireRole } from "@/lib/auth/require-role";

export const metadata: Metadata = { title: "Detalle del día | Reportes | Superadministrador" };

interface SuperadminDayDetailPageProps {
  params: Promise<{ fecha: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}

async function SuperadminDayDetailContent({ params, searchParams }: SuperadminDayDetailPageProps) {
  await requireRole("SUPERADMIN");
  const [{ fecha }, rawSearch] = await Promise.all([params, searchParams]);

  const getDayDetail = createGetDayDetail(new PrismaDayDetailRepository(prisma));

  let detail: Awaited<ReturnType<typeof getDayDetail>>;
  try {
    detail = await getDayDetail(fecha, rawSearch, {
      role: "SUPERADMIN",
      dockId: null,
      area: null,
    });
  } catch (error) {
    if (error instanceof DomainError && error.code === "INVALID_DATE") {
      notFound();
    }
    throw error;
  }

  return (
    <main className="mx-auto flex w-full max-w-[1360px] flex-1 flex-col px-4 py-6 sm:px-6">
      <DayDetailView
        detail={detail}
        basePath={`/superadmin/reportes/dia/${detail.dateKey}`}
        backHref="/superadmin/reportes"
        backLabel="Volver a Reportes"
        csvBasePath={`/api/superadmin/reportes/dia/${detail.dateKey}/export.csv`}
      />
    </main>
  );
}

export default function SuperadminDayDetailPage(props: SuperadminDayDetailPageProps) {
  return (
    <Suspense
      fallback={
        <main className="mx-auto flex w-full max-w-[1360px] flex-1 flex-col px-4 py-6 sm:px-6">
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
      <SuperadminDayDetailContent {...props} />
    </Suspense>
  );
}
