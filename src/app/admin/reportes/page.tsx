import type { Metadata } from "next";
import { Suspense } from "react";

import { createGenerateReport } from "@/application/reports/generate-report";
import { InputError } from "@/application/shared/input-error";
import {
  SkeletonCard,
  SkeletonHeader,
  SkeletonRegion,
  SkeletonTable,
} from "@/components/ui/skeleton";
import { DomainError } from "@/domain/shared/domain-error";
import { prisma } from "@/infrastructure/db/prisma";
import { PrismaReportRepository } from "@/infrastructure/reports/prisma-report-repository";
import { requireRole } from "@/lib/auth/require-role";

import { ReportsView } from "./reports-view";

export const metadata: Metadata = { title: "Reportes · Administración" };

interface ReportesPageProps {
  searchParams: Promise<{
    preset?: string;
    from?: string;
    to?: string;
    dockId?: string;
  }>;
}

async function ReportesContent({ searchParams }: ReportesPageProps) {
  const user = await requireRole("ADMIN", "SUPERADMIN");
  const params = await searchParams;
  const dbUser = await prisma.user.findUnique({
    where: { id: user.id },
    select: { dockId: true },
  });

  const actor = {
    role: user.role === "SUPERADMIN" ? ("SUPERADMIN" as const) : ("ADMIN" as const),
    dockId: dbUser?.dockId ?? null,
  };

  const generateReport = createGenerateReport(new PrismaReportRepository(prisma));

  // Los datos se calculan dentro del try y el JSX se arma afuera (React no atrapa errores de
  // render con try/catch). Si el rango de la URL es inválido, se avisa y se usan los últimos 7 días.
  let report: Awaited<ReturnType<typeof generateReport>>;
  let rangeWarning: string | null = null;
  try {
    report = await generateReport(
      {
        preset: params.preset ?? "7d",
        from: params.from,
        to: params.to,
        dockId: params.dockId,
      },
      actor,
    );
  } catch (error) {
    if (!(error instanceof InputError || error instanceof DomainError)) throw error;
    rangeWarning = `${error.message} Se muestran los últimos 7 días.`;
    report = await generateReport({ preset: "7d" }, actor);
  }

  return (
    <main className="mx-auto flex w-full max-w-6xl flex-1 flex-col gap-4 px-4 py-6 sm:px-6">
      {rangeWarning && (
        <p
          role="alert"
          className="bg-warning-bg text-warning-ink rounded-2xl p-4 text-sm font-bold"
        >
          {rangeWarning}
        </p>
      )}
      <ReportsView report={report} />
    </main>
  );
}

export default function AdminReportesPage({ searchParams }: ReportesPageProps) {
  return (
    <Suspense
      fallback={
        <main className="mx-auto flex w-full max-w-6xl flex-1 flex-col px-4 py-6 sm:px-6">
          <SkeletonRegion label="Cargando reportes…" className="space-y-6">
            <SkeletonHeader showBack={false} />
            <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
              <SkeletonCard lines={2} />
              <SkeletonCard lines={2} />
              <SkeletonCard lines={2} />
              <SkeletonCard lines={2} />
            </div>
            <SkeletonTable rows={5} cols={5} />
          </SkeletonRegion>
        </main>
      }
    >
      <ReportesContent searchParams={searchParams} />
    </Suspense>
  );
}
