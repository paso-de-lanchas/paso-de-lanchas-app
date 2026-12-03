import { Suspense } from "react";

import {
  Skeleton,
  SkeletonCard,
  SkeletonHeader,
  SkeletonList,
  SkeletonRegion,
} from "@/components/ui/skeleton";
import { evaluateBoardingTimeout } from "@/domain/schedule/boarding-timeout";
import { evaluateServiceOpen } from "@/domain/schedule/service-hours";
import { prisma } from "@/infrastructure/db/prisma";
import { PrismaDepartureRepository } from "@/infrastructure/departures/prisma-departure-repository";
import { PrismaScheduleIncidentRepository } from "@/infrastructure/schedule/prisma-schedule-incident-repository";
import { requireRole } from "@/lib/auth/require-role";

import { DockTrips } from "./dock-trips";
import { OperationClient } from "./operation-client";

interface OperacionPageProps {
  searchParams: Promise<{ dockId?: string }>;
}

async function OperacionContent({ searchParams }: OperacionPageProps) {
  const user = await requireRole("ADMIN");
  const params = await searchParams;
  const repo = new PrismaDepartureRepository(prisma);
  const scheduleRepo = new PrismaScheduleIncidentRepository(prisma);

  const dbUser = await prisma.user.findUnique({
    where: { id: user.id },
    select: { dockId: true },
  });
  const userDockId = dbUser?.dockId ?? null;

  const docks = await repo.listDocks();
  const lockDock = Boolean(userDockId);
  const selectedDockId =
    userDockId ??
    (params.dockId && docks.some((d) => d.id === params.dockId)
      ? params.dockId
      : (docks[0]?.id ?? ""));

  const now = new Date();

  const [vessels, departures, waitlist, hours, overrides, maxBoardingMinutes] = selectedDockId
    ? await Promise.all([
        repo.listEligibleVessels(),
        repo.listDeparturesByDock(selectedDockId),
        repo.listWaitlistByDock(selectedDockId),
        scheduleRepo.listServiceHoursByDock(selectedDockId),
        scheduleRepo.listActiveOverridesByDock(selectedDockId, now),
        scheduleRepo.getMaxBoardingMinutes(),
      ])
    : [[], [], [], [], [], 20];

  const boarding = departures.find((d) => d.status === "BOARDING") ?? null;
  const queued = departures.filter((d) => d.status === "QUEUED");
  const activeDeparturesForIncident = departures.filter(
    (d) =>
      d.status === "QUEUED" ||
      d.status === "BOARDING" ||
      d.status === "BOARDING_CLOSED" ||
      d.status === "IN_TRANSIT",
  );

  const serviceStatus = evaluateServiceOpen(hours, overrides, now);
  const extraServiceActive = overrides.some((o) => o.type === "EXTRA_SERVICE");
  const boardingTimeout = boarding
    ? evaluateBoardingTimeout(boarding.boardingStartedAt, now, maxBoardingMinutes)
    : {
        overdue: false,
        elapsedMinutes: 0,
        maxMinutes: maxBoardingMinutes,
      };

  return (
    <main className="mx-auto flex w-full max-w-6xl flex-1 flex-col gap-6 px-4 py-6 sm:px-6">
      <header>
        <h1 className="font-heading text-ink text-2xl font-bold tracking-tight sm:text-3xl">
          Operación del muelle
        </h1>
        <p className="text-ink-muted mt-0.5 text-sm">
          Fila de embarcaciones, apertura y cierre de abordaje, viajes en tránsito, lista de espera
          e incidentes.
        </p>
      </header>

      {selectedDockId ? (
        <OperationClient
          docks={docks}
          selectedDockId={selectedDockId}
          lockDock={lockDock}
          vessels={vessels}
          boarding={boarding}
          queued={queued}
          waitlist={waitlist}
          activeDepartures={activeDeparturesForIncident}
          serviceOpen={serviceStatus.open}
          serviceReason={serviceStatus.reason ?? null}
          extraServiceActive={extraServiceActive}
          boardingTimeout={boardingTimeout}
          tripsSlot={
            lockDock ? (
              <Suspense
                fallback={
                  <SkeletonRegion label="Cargando viajes…" className="space-y-3">
                    <Skeleton className="h-6 w-36" />
                    <SkeletonList count={2} lines={2} hasAction />
                  </SkeletonRegion>
                }
              >
                <DockTrips dockId={selectedDockId} />
              </Suspense>
            ) : null
          }
        />
      ) : (
        <p className="text-ink-muted text-sm">No hay muelles configurados en el sistema.</p>
      )}
    </main>
  );
}

// La sesión se lee dentro de <Suspense> (cacheComponents de Next.js 16).
export default function OperacionPage({ searchParams }: OperacionPageProps) {
  return (
    <Suspense
      fallback={
        <main className="mx-auto max-w-6xl px-4 py-6 sm:px-6">
          <SkeletonRegion label="Cargando operación…" className="space-y-6">
            <SkeletonHeader showBack={false} />
            <div className="grid gap-4 md:grid-cols-2">
              <SkeletonCard lines={3} hasAction />
              <SkeletonCard lines={3} hasAction />
            </div>
            <SkeletonList count={2} lines={2} />
          </SkeletonRegion>
        </main>
      }
    >
      <OperacionContent searchParams={searchParams} />
    </Suspense>
  );
}
