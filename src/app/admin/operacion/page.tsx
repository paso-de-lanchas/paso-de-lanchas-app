import { Suspense } from "react";

import {
  Skeleton,
  SkeletonCard,
  SkeletonHeader,
  SkeletonList,
  SkeletonRegion,
} from "@/components/ui/skeleton";
import { canOperateKind } from "@/domain/auth/staff-area";
import { evaluateBoardingTimeout } from "@/domain/schedule/boarding-timeout";
import { evaluateServiceOpen } from "@/domain/schedule/service-hours";
import { prisma } from "@/infrastructure/db/prisma";
import { PrismaDepartureRepository } from "@/infrastructure/departures/prisma-departure-repository";
import { PrismaScheduleIncidentRepository } from "@/infrastructure/schedule/prisma-schedule-incident-repository";
import { getCurrentStaffPost } from "@/lib/auth/auth";
import { requireRole } from "@/lib/auth/require-role";

import { DockTrips } from "./dock-trips";
import {
  OperationClient,
  type PendingArrivalItem,
  type PendingStartItem,
} from "./operation-client";

interface OperacionPageProps {
  searchParams: Promise<{ dockId?: string }>;
}

async function OperacionContent({ searchParams }: OperacionPageProps) {
  const user = await requireRole("ADMIN");
  const params = await searchParams;
  const repo = new PrismaDepartureRepository(prisma);
  const scheduleRepo = new PrismaScheduleIncidentRepository(prisma);

  const post = await getCurrentStaffPost(user.id);
  const userDockId = post.dockId;
  const area = post.area;

  const docks = await repo.listDocks();
  const lockDock = Boolean(userDockId);
  const selectedDockId =
    userDockId ??
    (params.dockId && docks.some((d) => d.id === params.dockId)
      ? params.dockId
      : (docks[0]?.id ?? ""));

  const now = new Date();

  const [allVessels, allDepartures, waitlist, hours, overrides, maxBoardingMinutes] = selectedDockId
    ? await Promise.all([
        repo.listEligibleVessels(),
        repo.listDeparturesByDock(selectedDockId),
        repo.listWaitlistByDock(selectedDockId),
        scheduleRepo.listServiceHoursByDock(selectedDockId),
        scheduleRepo.listActiveOverridesByDock(selectedDockId, now),
        scheduleRepo.getMaxBoardingMinutes(),
      ])
    : [[], [], [], [], [], 20];

  const vessels = allVessels.filter((v) => canOperateKind(area, v.kind));
  const departures = allDepartures.filter((d) => canOperateKind(area, d.vesselKind));

  // Nombres de choferes para las tarjetas "Por confirmar".
  const driverIds = Array.from(
    new Set(
      departures
        .flatMap((d) => [d.driverId, d.startRequestedById])
        .filter((id): id is string => Boolean(id)),
    ),
  );
  const drivers =
    driverIds.length > 0
      ? await prisma.user.findMany({
          where: { id: { in: driverIds } },
          select: { id: true, fullName: true },
        })
      : [];
  const driverNameMap = new Map(drivers.map((d) => [d.id, d.fullName]));
  const vesselMap = new Map(vessels.map((v) => [v.id, v]));
  const dockNameMap = new Map(docks.map((d) => [d.id, d.name]));

  const boatBoarding =
    departures.find((d) => d.status === "BOARDING" && d.vesselKind === "BOAT") ?? null;
  const ferryBoarding =
    departures.find((d) => d.status === "BOARDING" && d.vesselKind === "FERRY") ?? null;

  const boatQueued = departures.filter((d) => d.status === "QUEUED" && d.vesselKind === "BOAT");
  const ferryQueued = departures.filter((d) => d.status === "QUEUED" && d.vesselKind === "FERRY");

  const pendingArrivals: PendingArrivalItem[] = departures
    .filter((d) => d.status === "QUEUED" && d.arrivalConfirmedAt === null)
    .map((d) => {
      const v = vesselMap.get(d.vesselId);
      return {
        departureId: d.id,
        vesselCode: v?.code ?? "—",
        vesselName: v?.name ?? "Embarcación",
        vesselKind: d.vesselKind,
        driverName: (d.driverId && driverNameMap.get(d.driverId)) || "Chofer asignado",
        createdAtIso: d.createdAt.toISOString(),
        isReturn: Boolean(d.returnOfId),
      };
    });

  const pendingStarts: PendingStartItem[] = departures
    .filter(
      (d) =>
        (d.status === "BOARDING" || d.status === "BOARDING_CLOSED") && d.startRequestedAt !== null,
    )
    .map((d) => {
      const v = vesselMap.get(d.vesselId);
      const requesterId = d.startRequestedById ?? d.driverId;
      return {
        departureId: d.id,
        vesselCode: v?.code ?? "—",
        vesselName: v?.name ?? "Embarcación",
        vesselKind: d.vesselKind,
        driverName: (requesterId && driverNameMap.get(requesterId)) || "Chofer asignado",
        destinationDockName: dockNameMap.get(d.destinationDockId) ?? "Destino",
        occupiedSeats: d.occupiedSeats,
        passengerCapacity: d.passengerCapacity,
        requestedAtIso: d.startRequestedAt!.toISOString(),
      };
    });

  const activeDeparturesForIncident = departures.filter(
    (d) =>
      d.status === "QUEUED" ||
      d.status === "BOARDING" ||
      d.status === "BOARDING_CLOSED" ||
      d.status === "IN_TRANSIT",
  );

  const serviceStatus = evaluateServiceOpen(hours, overrides, now);
  const extraServiceActive = overrides.some((o) => o.type === "EXTRA_SERVICE");

  const emptyTimeout = { overdue: false, elapsedMinutes: 0, maxMinutes: maxBoardingMinutes };
  const boatBoardingTimeout = boatBoarding
    ? evaluateBoardingTimeout(boatBoarding.boardingStartedAt, now, maxBoardingMinutes)
    : emptyTimeout;
  const ferryBoardingTimeout = ferryBoarding
    ? evaluateBoardingTimeout(ferryBoarding.boardingStartedAt, now, maxBoardingMinutes)
    : emptyTimeout;

  return (
    <main className="mx-auto flex w-full max-w-6xl flex-1 flex-col gap-6 px-4 py-6 sm:px-6">
      <header>
        <h1 className="font-heading text-ink text-2xl font-bold tracking-tight sm:text-3xl">
          Operación del muelle
        </h1>
        <p className="text-ink-muted mt-0.5 text-sm">
          Confirmaciones del chofer, filas separadas de Lanchas y Transbordador, viajes en tránsito,
          lista de espera e incidentes.
        </p>
      </header>

      {selectedDockId ? (
        <OperationClient
          docks={docks}
          selectedDockId={selectedDockId}
          lockDock={lockDock}
          area={area}
          vessels={vessels}
          boatBoarding={boatBoarding}
          ferryBoarding={ferryBoarding}
          boatQueued={boatQueued}
          ferryQueued={ferryQueued}
          pendingArrivals={pendingArrivals}
          pendingStarts={pendingStarts}
          waitlist={waitlist}
          activeDepartures={activeDeparturesForIncident}
          serviceOpen={serviceStatus.open}
          serviceReason={serviceStatus.reason ?? null}
          extraServiceActive={extraServiceActive}
          boatBoardingTimeout={boatBoardingTimeout}
          ferryBoardingTimeout={ferryBoardingTimeout}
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
                <DockTrips dockId={selectedDockId} area={area} />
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
