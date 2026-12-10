/**
 * Objetos planos (sin instancias de Date) compartidos entre el servidor (`/chofer`,
 * `GET /api/chofer/embarcaciones`) y los componentes de cliente del chofer.
 */
import type { DepartureStatus } from "@/domain/departures/departure-state";
import type { VesselKind, VesselStatus } from "@/domain/fleet/vessel";
import { formatDurationLabel, formatMexicoTime } from "@/domain/trips/trip-rules";

import type { DriverTodayTripsSummary } from "./list-driver-today-trips";
import type { MyVessel } from "./list-my-vessels";
import type { DriverVesselVehicleSpace } from "./ports";

export interface DriverDockStatusView {
  id: string;
  code: string;
  name: string;
  open: boolean;
  opensAtLabel: string | null;
  reason: string | null;
}

export interface DriverVesselDepartureView {
  id: string;
  status: DepartureStatus;
  queuePosition: number | null;
  queueTotal: number | null;
  originDockId: string | null;
  originDockCode: string;
  originDockName: string;
  destinationDockId: string | null;
  destinationDockCode: string;
  destinationDockName: string;
  occupiedSeats: number;
  passengerCapacity: number;
  arrivalConfirmedAtIso: string | null;
  startRequestedAtIso: string | null;
  lastStartRejectionReason: string | null;
  seatReleaseRequestedAtIso: string | null;
  lastSeatReleaseRejectionReason: string | null;
  queueExitRequestedAtIso: string | null;
  lastQueueExitRejectionReason: string | null;
  departedAtIso: string | null;
  vehicleCapacities: DriverVesselVehicleSpace[];
}

export interface DriverVesselView {
  vesselId: string;
  code: string;
  name: string;
  kind: VesselKind;
  color: string | null;
  passengerCapacity: number;
  status: VesselStatus;
  inUseByMe: boolean;
  inUseByOtherName: string | null;
  availableSeats: number | null;
  canRequestStart: boolean;
  hasPendingStartRequest: boolean;
  canRequestSeatRelease: boolean;
  hasPendingSeatRelease: boolean;
  canRequestQueueExit: boolean;
  hasPendingQueueExit: boolean;
  canStart: boolean;
  canFinish: boolean;
  departure: DriverVesselDepartureView | null;
  lastCancelledDeparture: {
    originDockName: string;
    cancelReason: string;
  } | null;
}

export interface DriverTodayTripView {
  id: string;
  vesselCode: string;
  vesselName: string;
  vesselKind: VesselKind;
  originDockName: string;
  destinationDockName: string;
  occupiedSeats: number;
  passengerCapacity: number;
  departedTimeLabel: string;
  arrivedTimeLabel: string;
  durationSeconds: number;
  durationLabel: string;
}

export interface DriverTodayTripsView {
  trips: DriverTodayTripView[];
  totalTrips: number;
  totalPassengers: number;
}

export function toDriverVesselView(vessel: MyVessel): DriverVesselView {
  return {
    vesselId: vessel.vesselId,
    code: vessel.code,
    name: vessel.name,
    kind: vessel.kind,
    color: vessel.color,
    passengerCapacity: vessel.passengerCapacity,
    status: vessel.status,
    inUseByMe: vessel.inUseByMe ?? false,
    inUseByOtherName: vessel.inUseByOtherName ?? null,
    availableSeats: vessel.availableSeats,
    canRequestStart: vessel.canRequestStart,
    hasPendingStartRequest: vessel.hasPendingStartRequest,
    canRequestSeatRelease: vessel.canRequestSeatRelease,
    hasPendingSeatRelease: vessel.hasPendingSeatRelease,
    canRequestQueueExit: vessel.canRequestQueueExit,
    hasPendingQueueExit: vessel.hasPendingQueueExit,
    canStart: vessel.canStart,
    canFinish: vessel.canFinish,
    departure: vessel.departure
      ? {
          id: vessel.departure.id,
          status: vessel.departure.status,
          queuePosition: vessel.departure.queuePosition,
          queueTotal: vessel.departure.queueTotal ?? null,
          originDockId: vessel.departure.originDockId ?? null,
          originDockCode: vessel.departure.originDockCode,
          originDockName: vessel.departure.originDockName,
          destinationDockId: vessel.departure.destinationDockId ?? null,
          destinationDockCode: vessel.departure.destinationDockCode,
          destinationDockName: vessel.departure.destinationDockName,
          occupiedSeats: vessel.departure.occupiedSeats,
          passengerCapacity: vessel.departure.passengerCapacity,
          arrivalConfirmedAtIso: vessel.departure.arrivalConfirmedAt
            ? vessel.departure.arrivalConfirmedAt.toISOString()
            : null,
          startRequestedAtIso: vessel.departure.startRequestedAt
            ? vessel.departure.startRequestedAt.toISOString()
            : null,
          lastStartRejectionReason: vessel.departure.lastStartRejectionReason ?? null,
          seatReleaseRequestedAtIso: vessel.departure.seatReleaseRequestedAt
            ? vessel.departure.seatReleaseRequestedAt.toISOString()
            : null,
          lastSeatReleaseRejectionReason: vessel.departure.lastSeatReleaseRejectionReason ?? null,
          queueExitRequestedAtIso: vessel.departure.queueExitRequestedAt
            ? vessel.departure.queueExitRequestedAt.toISOString()
            : null,
          lastQueueExitRejectionReason: vessel.departure.lastQueueExitRejectionReason ?? null,
          departedAtIso: vessel.departure.departedAt
            ? vessel.departure.departedAt.toISOString()
            : null,
          vehicleCapacities: vessel.departure.vehicleCapacities,
        }
      : null,
    lastCancelledDeparture: vessel.lastCancelledDeparture ?? null,
  };
}

export function toDriverTodayTripsView(summary: DriverTodayTripsSummary): DriverTodayTripsView {
  return {
    totalTrips: summary.totalTrips,
    totalPassengers: summary.totalPassengers,
    trips: summary.trips.map((trip) => ({
      id: trip.id,
      vesselCode: trip.vesselCode,
      vesselName: trip.vesselName,
      vesselKind: trip.vesselKind,
      originDockName: trip.originDockName,
      destinationDockName: trip.destinationDockName,
      occupiedSeats: trip.occupiedSeats,
      passengerCapacity: trip.passengerCapacity,
      departedTimeLabel: formatMexicoTime(trip.departedAt),
      arrivedTimeLabel: formatMexicoTime(trip.arrivedAt),
      durationSeconds: trip.durationSeconds,
      durationLabel: formatDurationLabel(trip.durationSeconds),
    })),
  };
}
