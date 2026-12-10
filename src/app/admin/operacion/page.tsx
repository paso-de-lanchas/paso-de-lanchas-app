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
import { evaluateServiceOpen, SERVICE_TIMEZONE } from "@/domain/schedule/service-hours";
import type { DockServiceRequestRecord } from "@/application/schedule/ports";
import { prisma } from "@/infrastructure/db/prisma";
import { PrismaDepartureRepository } from "@/infrastructure/departures/prisma-departure-repository";
import { PrismaScheduleIncidentRepository } from "@/infrastructure/schedule/prisma-schedule-incident-repository";
import { PrismaServiceRequestRepository } from "@/infrastructure/schedule/prisma-service-request-repository";
import { getCurrentStaffPost } from "@/lib/auth/auth";
import { requireRole } from "@/lib/auth/require-role";

import { DockTrips } from "./dock-trips";
import {
  OperationClient,
  type PendingArrivalItem,
  type PendingQueueExitItem,
  type PendingSeatReleaseItem,
  type PendingStartItem,
  type ServiceRequestView,
} from "./operation-client";

const mexicoHHMM = new Intl.DateTimeFormat("es-MX", {
  timeZone: SERVICE_TIMEZONE,
  hour: "2-digit",
  minute: "2-digit",
  hour12: false,
});

function toServiceRequestView(row: DockServiceRequestRecord): ServiceRequestView {
  return {
    id: row.id,
    kind: row.kind,
    reason: row.reason,
    extraEndsAtLabel: row.extraEndsAt ? mexicoHHMM.format(row.extraEndsAt) : null,
    requestingDockName: row.requestingDockName,
    targetDockName: row.targetDockName,
    requestedByName: row.requestedByName,
    status: row.status,
    respondedByName: row.respondedByName,
    respondedAtIso: row.respondedAt ? row.respondedAt.toISOString() : null,
    responseReason: row.responseReason,
    createdAtIso: row.createdAt.toISOString(),
  };
}

interface OperacionPageProps {
  searchParams: Promise<{ dockId?: string }>;
}

async function OperacionContent({ searchParams }: OperacionPageProps) {
  const user = await requireRole("ADMIN");
  const params = await searchParams;
  const repo = new PrismaDepartureRepository(prisma);
  const scheduleRepo = new PrismaScheduleIncidentRepository(prisma);
  const serviceRequestRepo = new PrismaServiceRequestRepository(prisma);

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
  const since24h = new Date(now.getTime() - 24 * 60 * 60 * 1000);

  const [
    allVessels,
    allDepartures,
    waitlist,
    hours,
    overrides,
    maxBoardingMinutes,
    incomingServiceRequests,
    outgoingPendingRequest,
    recentRejectedRequest,
  ] = selectedDockId
    ? await Promise.all([
        repo.listEligibleVessels(),
        repo.listDeparturesByDock(selectedDockId),
        repo.listWaitlistByDock(selectedDockId),
        scheduleRepo.listServiceHoursByDock(selectedDockId),
        scheduleRepo.listActiveOverridesByDock(selectedDockId, now),
        scheduleRepo.getMaxBoardingMinutes(),
        serviceRequestRepo.listIncomingPendingByDock(selectedDockId),
        serviceRequestRepo.findOutgoingPendingByDock(selectedDockId),
        serviceRequestRepo.findRecentRejectedByDock(selectedDockId, since24h),
      ])
    : [[], [], [], [], [], 20, [], null, null];

  const vessels = allVessels.filter((v) => canOperateKind(area, v.kind));
  const departures = allDepartures.filter((d) => canOperateKind(area, d.vesselKind));

  // Nombres de choferes para las tarjetas "Por confirmar".
  const driverIds = Array.from(
    new Set(
      departures
        .flatMap((d) => [
          d.driverId,
          d.startRequestedById,
          d.seatReleaseRequestedById,
          d.queueExitRequestedById,
        ])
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

  const pendingSeatReleases: PendingSeatReleaseItem[] = departures
    .filter(
      (d) =>
        d.status === "BOARDING_CLOSED" &&
        d.vesselKind === "BOAT" &&
        d.seatReleaseRequestedAt != null,
    )
    .map((d) => {
      const v = vesselMap.get(d.vesselId);
      const requesterId = d.seatReleaseRequestedById ?? d.driverId;
      return {
        departureId: d.id,
        vesselCode: v?.code ?? "—",
        vesselName: v?.name ?? "Embarcación",
        driverName: (requesterId && driverNameMap.get(requesterId)) || "Chofer asignado",
        occupiedSeats: d.occupiedSeats,
        passengerCapacity: d.passengerCapacity,
        availableSeats: Math.max(0, d.passengerCapacity - d.occupiedSeats),
        requestedAtIso: d.seatReleaseRequestedAt!.toISOString(),
      };
    });

  const queueExitDepartures = departures.filter(
    (d) => d.status === "QUEUED" && d.arrivalConfirmedAt !== null && d.queueExitRequestedAt != null,
  );
  const reservedCountsByDep = new Map<string, number>();
  if (queueExitDepartures.length > 0) {
    const grouped = await prisma.boarding.groupBy({
      by: ["departureId"],
      where: {
        departureId: { in: queueExitDepartures.map((d) => d.id) },
        status: "BOARDED",
      },
      _count: { _all: true },
    });
    for (const row of grouped) {
      reservedCountsByDep.set(row.departureId, row._count._all);
    }
  }

  const pendingQueueExits: PendingQueueExitItem[] = queueExitDepartures.map((d) => {
    const v = vesselMap.get(d.vesselId);
    const requesterId = d.queueExitRequestedById ?? d.driverId;
    return {
      departureId: d.id,
      vesselCode: v?.code ?? "—",
      vesselName: v?.name ?? "Embarcación",
      vesselKind: d.vesselKind,
      driverName: (requesterId && driverNameMap.get(requesterId)) || "Chofer asignado",
      queuePosition: d.queuePosition,
      reservedSeatsCount: reservedCountsByDep.get(d.id) ?? 0,
      requestedAtIso: d.queueExitRequestedAt!.toISOString(),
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
  const serviceSuspended = serviceStatus.reasonCode === "SUSPENDED";
  const extraOverride = overrides.find((o) => o.type === "EXTRA_SERVICE") ?? null;
  const extraServiceActive = Boolean(extraOverride);
  const extraServiceEndsAtLabel = extraOverride?.endsAt
    ? mexicoHHMM.format(extraOverride.endsAt)
    : null;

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
          pendingSeatReleases={pendingSeatReleases}
          pendingQueueExits={pendingQueueExits}
          waitlist={waitlist}
          activeDepartures={activeDeparturesForIncident}
          serviceOpen={serviceStatus.open}
          serviceSuspended={serviceSuspended}
          serviceReason={serviceStatus.reason ?? null}
          extraServiceActive={extraServiceActive}
          extraServiceEndsAtLabel={extraServiceEndsAtLabel}
          incomingServiceRequests={incomingServiceRequests.map(toServiceRequestView)}
          outgoingPendingRequest={
            outgoingPendingRequest ? toServiceRequestView(outgoingPendingRequest) : null
          }
          recentRejectedRequest={
            recentRejectedRequest ? toServiceRequestView(recentRejectedRequest) : null
          }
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
