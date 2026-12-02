import { Suspense } from "react";
import {
  Skeleton,
  SkeletonCard,
  SkeletonHeader,
  SkeletonList,
  SkeletonRegion,
} from "@/components/ui/skeleton";
import { requireRole } from "@/lib/auth/require-role";
import { prisma } from "@/infrastructure/db/prisma";
import { PrismaDepartureRepository } from "@/infrastructure/departures/prisma-departure-repository";
import { PrismaScheduleIncidentRepository } from "@/infrastructure/schedule/prisma-schedule-incident-repository";
import { evaluateServiceOpen } from "@/domain/schedule/service-hours";
import { evaluateBoardingTimeout } from "@/domain/schedule/boarding-timeout";
import { OperationClient } from "./operation-client";
import { DockTrips } from "./dock-trips";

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
    <main className="text-ink mx-auto max-w-6xl space-y-6 p-6">
      <div>
        <h1 className="text-ink text-2xl font-bold">Operación del muelle</h1>
        <p className="text-ink/70 text-sm">
          Gestión de fila de embarcaciones, apertura/cierre de abordaje, horario e incidentes.
        </p>
      </div>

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
        />
      ) : (
        <p className="text-ink/60 text-sm">No hay muelles configurados en el sistema.</p>
      )}
      {lockDock && selectedDockId && (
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
      )}
    </main>
  );
}

// La sesión se lee dentro de <Suspense> (cacheComponents de Next.js 16).
export default function OperacionPage({ searchParams }: OperacionPageProps) {
  return (
    <Suspense
      fallback={
        <main className="mx-auto max-w-6xl p-6">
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
