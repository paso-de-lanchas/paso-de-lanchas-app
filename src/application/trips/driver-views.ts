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

export interface DriverVesselDepartureView {
  id: string;
  status: DepartureStatus;
  queuePosition: number | null;
  originDockCode: string;
  originDockName: string;
  destinationDockCode: string;
  destinationDockName: string;
  occupiedSeats: number;
  passengerCapacity: number;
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
  availableSeats: number | null;
  canStart: boolean;
  canFinish: boolean;
  departure: DriverVesselDepartureView | null;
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
    availableSeats: vessel.availableSeats,
    canStart: vessel.canStart,
    canFinish: vessel.canFinish,
    departure: vessel.departure
      ? {
          id: vessel.departure.id,
          status: vessel.departure.status,
          queuePosition: vessel.departure.queuePosition,
          originDockCode: vessel.departure.originDockCode,
          originDockName: vessel.departure.originDockName,
          destinationDockCode: vessel.departure.destinationDockCode,
          destinationDockName: vessel.departure.destinationDockName,
          occupiedSeats: vessel.departure.occupiedSeats,
          passengerCapacity: vessel.departure.passengerCapacity,
          departedAtIso: vessel.departure.departedAt
            ? vessel.departure.departedAt.toISOString()
            : null,
          vehicleCapacities: vessel.departure.vehicleCapacities,
        }
      : null,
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
