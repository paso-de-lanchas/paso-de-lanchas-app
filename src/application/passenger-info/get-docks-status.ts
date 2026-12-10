import { type Clock, systemClock } from "@/application/shared/ports";
import {
  estimateArrival,
  estimateDeparture,
  estimateQueueDepartures,
} from "@/domain/passenger-info/eta";
import { DEFAULT_MAX_BOARDING_MINUTES } from "@/domain/schedule/boarding-timeout";
import {
  evaluateServiceOpen,
  SERVICE_TIMEZONE,
  type ServiceOpenResult,
} from "@/domain/schedule/service-hours";

import type {
  ActiveBoardingDepartureRow,
  ActiveInboundDepartureRow,
  BoardingDepartureStatusCode,
  PassengerInfoRepository,
  VesselKindCode,
} from "./ports";

const mexicoTimeFormatter = new Intl.DateTimeFormat("es-MX", {
  timeZone: SERVICE_TIMEZONE,
  hour: "2-digit",
  minute: "2-digit",
  hour12: false,
});

function formatMexicoHHMM(date: Date): string {
  return mexicoTimeFormatter.format(date);
}

export interface BoardingVesselView {
  departureId: string;
  status: BoardingDepartureStatusCode;
  vesselName: string;
  vesselKind: VesselKindCode;
  vesselColor: string | null;
  vesselPhotoUrl: string | null;
  passengerCapacity: number;
  occupiedSeats: number;
  driverName: string | null;
  estimatedDepartureLabel: string;
  estimatedDepartureIso: string | null;
}

export interface InboundVesselView {
  departureId: string;
  originDockName: string;
  vesselName: string;
  vesselKind: VesselKindCode;
  vesselColor: string | null;
  vesselPhotoUrl: string | null;
  estimatedArrivalLabel: string;
  estimatedArrivalIso: string | null;
}

export interface QueuedVesselView {
  departureId: string;
  queuePosition: number;
  vesselCode: string;
  vesselName: string;
  vesselKind: VesselKindCode;
  vesselColor: string | null;
  arrivalConfirmed: boolean;
  estimatedDepartureLabel: string;
  estimatedDepartureTimeLabel: string | null;
  estimatedDepartureIso: string | null;
  estimatedMinutes: number | null;
}

export interface DockStatusView {
  dockId: string;
  dockCode: string;
  dockName: string;
  serviceOpen: boolean;
  serviceStatusCode: ServiceOpenResult["reasonCode"];
  serviceStatusLabel: string | null;
  boarding: BoardingVesselView[];
  queued: QueuedVesselView[];
  inbound: InboundVesselView[];
}

export interface DocksStatusResult {
  updatedAtIso: string;
  crossingMinutes: number;
  docks: DockStatusView[];
}

export interface GetDocksStatusDeps {
  repo: PassengerInfoRepository;
  clock?: Clock;
}

function toBoardingVesselView(row: ActiveBoardingDepartureRow, now: Date): BoardingVesselView {
  if (row.status === "BOARDING_CLOSED") {
    return {
      departureId: row.id,
      status: row.status,
      vesselName: row.vesselName,
      vesselKind: row.vesselKind,
      vesselColor: row.vesselColor,
      vesselPhotoUrl: row.vesselPhotoUrl,
      passengerCapacity: row.passengerCapacity,
      occupiedSeats: row.occupiedSeats,
      driverName: row.driverName,
      estimatedDepartureLabel: "Abordaje cerrado · por salir",
      estimatedDepartureIso: null,
    };
  }

  const eta = estimateDeparture(
    row.passengerCapacity,
    row.occupiedSeats,
    row.boardingStartedAt,
    now,
  );

  return {
    departureId: row.id,
    status: row.status,
    vesselName: row.vesselName,
    vesselKind: row.vesselKind,
    vesselColor: row.vesselColor,
    vesselPhotoUrl: row.vesselPhotoUrl,
    passengerCapacity: row.passengerCapacity,
    occupiedSeats: row.occupiedSeats,
    driverName: row.driverName,
    estimatedDepartureLabel: eta.label,
    estimatedDepartureIso: eta.estimatedAt ? eta.estimatedAt.toISOString() : null,
  };
}

function toInboundVesselView(
  row: ActiveInboundDepartureRow,
  crossingMinutes: number,
  now: Date,
): InboundVesselView {
  const eta = estimateArrival(row.departedAt, crossingMinutes, now);

  return {
    departureId: row.id,
    originDockName: row.originDockName,
    vesselName: row.vesselName,
    vesselKind: row.vesselKind,
    vesselColor: row.vesselColor,
    vesselPhotoUrl: row.vesselPhotoUrl,
    estimatedArrivalLabel: eta.label,
    estimatedArrivalIso: eta.estimatedAt ? eta.estimatedAt.toISOString() : null,
  };
}

export function createGetDocksStatus(deps: GetDocksStatusDeps) {
  const clock = deps.clock ?? systemClock;

  return async function getDocksStatus(): Promise<DocksStatusResult> {
    const now = clock.now();
    const snapshot = await deps.repo.getDocksLiveSnapshot(now);
    const fallbackBoardingMinutes = snapshot.maxBoardingMinutes ?? DEFAULT_MAX_BOARDING_MINUTES;
    const allServiceHours = snapshot.serviceHours ?? [];
    const allActiveOverrides = snapshot.activeOverrides ?? [];
    const allQueued = snapshot.queuedDepartures ?? [];

    const docks: DockStatusView[] = snapshot.docks.map((dock) => {
      const dockHours = allServiceHours.filter((h) => h.dockId === dock.id);
      const dockOverrides = allActiveOverrides.filter((o) => o.dockId === dock.id);
      const hasScheduleData = dockHours.length > 0 || dockOverrides.length > 0;
      const serviceEval: ServiceOpenResult = hasScheduleData
        ? evaluateServiceOpen(dockHours, dockOverrides, now)
        : { open: true, reasonCode: "REGULAR_HOURS" };
      const serviceStatusLabel =
        serviceEval.reasonCode === "SUSPENDED"
          ? "Servicio suspendido"
          : serviceEval.reasonCode === "OUT_OF_SERVICE_HOURS"
            ? "Servicio cerrado"
            : null;

      const dockBoardingRows = snapshot.boardingDepartures.filter(
        (d) => d.originDockId === dock.id,
      );

      const boardingRowByKind = new Map<VesselKindCode, ActiveBoardingDepartureRow>();
      for (const kind of ["BOAT", "FERRY"] as const) {
        const found =
          dockBoardingRows.find((d) => d.vesselKind === kind && d.status === "BOARDING") ??
          dockBoardingRows.find((d) => d.vesselKind === kind);
        if (found) boardingRowByKind.set(kind, found);
      }

      const boardingByKind = (["BOAT", "FERRY"] as const)
        .map((kind) => boardingRowByKind.get(kind))
        .filter((row): row is ActiveBoardingDepartureRow => Boolean(row))
        .map((row) => {
          const view = toBoardingVesselView(row, now);
          if (!serviceEval.open && serviceStatusLabel) {
            return {
              ...view,
              estimatedDepartureLabel: serviceStatusLabel,
              estimatedDepartureIso: null,
            };
          }
          return view;
        });

      const queued: QueuedVesselView[] = [];
      for (const kind of ["BOAT", "FERRY"] as const) {
        const kindQueued = allQueued
          .filter((q) => q.originDockId === dock.id && q.vesselKind === kind)
          .sort((a, b) => a.queuePosition - b.queuePosition);

        if (kindQueued.length === 0) continue;

        const boardingRow = boardingRowByKind.get(kind) ?? null;
        const estimates = estimateQueueDepartures({
          boarding: boardingRow
            ? {
                capacity: boardingRow.passengerCapacity,
                occupied: boardingRow.occupiedSeats,
                boardingStartedAt: boardingRow.boardingStartedAt,
              }
            : null,
          queued: kindQueued.map((q) => ({
            capacity: q.passengerCapacity,
            arrivalConfirmed: q.arrivalConfirmedAt !== null,
          })),
          now,
          fallbackBoardingMinutes,
        });

        kindQueued.forEach((row, index) => {
          const arrivalConfirmed = row.arrivalConfirmedAt !== null;
          const estimate = estimates[index];
          if (!serviceEval.open && serviceStatusLabel) {
            queued.push({
              departureId: row.id,
              queuePosition: index + 1,
              vesselCode: row.vesselCode,
              vesselName: row.vesselName,
              vesselKind: row.vesselKind,
              vesselColor: row.vesselColor,
              arrivalConfirmed,
              estimatedDepartureLabel: serviceStatusLabel,
              estimatedDepartureTimeLabel: null,
              estimatedDepartureIso: null,
              estimatedMinutes: null,
            });
            return;
          }

          queued.push({
            departureId: row.id,
            queuePosition: index + 1,
            vesselCode: row.vesselCode,
            vesselName: row.vesselName,
            vesselKind: row.vesselKind,
            vesselColor: row.vesselColor,
            arrivalConfirmed,
            estimatedDepartureLabel: estimate?.label ?? "Por confirmar llegada",
            estimatedDepartureTimeLabel: estimate?.estimatedAt
              ? formatMexicoHHMM(estimate.estimatedAt)
              : null,
            estimatedDepartureIso: estimate?.estimatedAt
              ? estimate.estimatedAt.toISOString()
              : null,
            estimatedMinutes: estimate?.minutesRemaining ?? null,
          });
        });
      }

      const inbound = snapshot.inboundDepartures
        .filter((d) => d.destinationDockId === dock.id)
        .sort((a, b) => {
          const aTime = a.departedAt ? a.departedAt.getTime() : Number.POSITIVE_INFINITY;
          const bTime = b.departedAt ? b.departedAt.getTime() : Number.POSITIVE_INFINITY;
          return aTime - bTime;
        })
        .map((row) => toInboundVesselView(row, snapshot.crossingMinutes, now));

      return {
        dockId: dock.id,
        dockCode: dock.code,
        dockName: dock.name,
        serviceOpen: serviceEval.open,
        serviceStatusCode: serviceEval.reasonCode,
        serviceStatusLabel,
        boarding: boardingByKind,
        queued,
        inbound,
      };
    });

    return {
      updatedAtIso: now.toISOString(),
      crossingMinutes: snapshot.crossingMinutes,
      docks,
    };
  };
}
