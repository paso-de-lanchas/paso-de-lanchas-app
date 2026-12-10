import { systemClock, type Clock } from "@/application/shared/ports";
import type { VesselKind } from "@/domain/fares/fare";
import { extractFirstName } from "@/domain/map/crossing-route";
import {
  ageLabel,
  estimateArrivalFromPosition,
  isStale,
  isValidPoint,
  type ArrivalEstimate,
} from "@/domain/map/live-position";

export interface MapDock {
  id: string;
  code: string;
  name: string;
  latitude: number;
  longitude: number;
}

export interface InTransitDeparture {
  departureId: string;
  vesselCode: string;
  vesselName: string;
  vesselKind: VesselKind;
  vesselColor: string | null;
  driverFullName: string | null;
  originDockId: string;
  destinationDockId: string;
  departedAt: Date | null;
  occupiedSeats: number;
  passengerCapacity: number;
  vehiclesOccupied: number | null;
  vehiclesCapacity: number | null;
  lastLocation: {
    latitude: number;
    longitude: number;
    speedKmh: number | null;
    heading: number | null;
    recordedAt: Date;
  } | null;
}

export interface LiveMapRepository {
  listDocks(): Promise<MapDock[]>;
  /** Salidas "En tránsito" con su ÚLTIMA ubicación (sin datos personales sensibles). */
  listInTransit(): Promise<InTransitDeparture[]>;
  getCrossingMinutes(): Promise<number>;
  getMaxTripMinutes?(): Promise<number>;
}

export interface LiveVessel {
  departureId: string;
  vesselCode: string;
  vesselName: string;
  vesselKind: VesselKind;
  vesselColor: string | null;
  /** Solo el nombre de pila del chofer (sin apellidos, correo ni teléfono). */
  driverFirstName: string | null;
  originDockName: string;
  destinationDockName: string;
  occupiedSeats: number;
  passengerCapacity: number;
  vehiclesOccupied: number | null;
  vehiclesCapacity: number | null;
  position: { latitude: number; longitude: number; heading: number | null } | null;
  /** Sin ubicación reciente: se muestra "Última ubicación hace…" (RF-080). */
  stale: boolean;
  lastUpdateLabel: string | null;
  arrival: ArrivalEstimate;
  minutesInTransit: number | null;
  overdue: boolean;
}

export interface LiveMap {
  docks: MapDock[];
  vessels: LiveVessel[];
  maxTripMinutes: number;
  generatedAt: string;
}

const DEFAULT_MAX_TRIP_MINUTES = 60;

/** Mapa en vivo: muelles y embarcaciones en tránsito con su llegada estimada (RF-077 a RF-081). */
export function createGetLiveMap(deps: { repo: LiveMapRepository; clock?: Clock }) {
  const clock = deps.clock ?? systemClock;

  return async function getLiveMap(): Promise<LiveMap> {
    const [docks, departures, crossingMinutes, maxTripMinutes] = await Promise.all([
      deps.repo.listDocks(),
      deps.repo.listInTransit(),
      deps.repo.getCrossingMinutes(),
      deps.repo.getMaxTripMinutes
        ? deps.repo.getMaxTripMinutes()
        : Promise.resolve(DEFAULT_MAX_TRIP_MINUTES),
    ]);
    const now = clock.now();
    const dockById = new Map(docks.map((dock) => [dock.id, dock]));

    const vessels = departures.map((d): LiveVessel => {
      const destination = dockById.get(d.destinationDockId);
      const location = d.lastLocation && isValidPoint(d.lastLocation) ? d.lastLocation : null;
      const stale = !location || isStale(location.recordedAt, now);
      const minutesInTransit = d.departedAt
        ? Math.max(0, Math.floor((now.getTime() - d.departedAt.getTime()) / 60_000))
        : null;
      const overdue = minutesInTransit !== null && minutesInTransit > maxTripMinutes;
      return {
        departureId: d.departureId,
        vesselCode: d.vesselCode,
        vesselName: d.vesselName,
        vesselKind: d.vesselKind,
        vesselColor: d.vesselColor,
        driverFirstName: extractFirstName(d.driverFullName),
        originDockName: dockById.get(d.originDockId)?.name ?? "—",
        destinationDockName: destination?.name ?? "—",
        occupiedSeats: d.occupiedSeats,
        passengerCapacity: d.passengerCapacity,
        vehiclesOccupied: d.vehiclesOccupied,
        vehiclesCapacity: d.vehiclesCapacity,
        position: location
          ? {
              latitude: location.latitude,
              longitude: location.longitude,
              heading: location.heading,
            }
          : null,
        stale,
        lastUpdateLabel: location ? ageLabel(location.recordedAt, now) : null,
        arrival: destination
          ? estimateArrivalFromPosition({
              position: location,
              destination,
              departedAt: d.departedAt,
              crossingMinutes,
              now,
            })
          : { minutes: null, label: "Calculando…", basis: "NONE" },
        minutesInTransit,
        overdue,
      };
    });

    // Primero las que llegan antes.
    vessels.sort(
      (a, b) =>
        (a.arrival.minutes ?? Number.MAX_SAFE_INTEGER) -
        (b.arrival.minutes ?? Number.MAX_SAFE_INTEGER),
    );

    return { docks, vessels, maxTripMinutes, generatedAt: now.toISOString() };
  };
}
