import type { Clock } from "@/application/shared/ports";
import { DomainError } from "@/domain/shared/domain-error";

import { recordLocationInputSchema } from "./location-input";
import type { LocationStore, TripRepository } from "./ports";

export const MAX_POINTS_PER_MINUTE = 30;
const FUTURE_TOLERANCE_MS = 30_000;
const BEFORE_DEPARTURE_TOLERANCE_MS = 60_000;

export interface RecordLocationCommand {
  driverId: string;
  departureId: string;
  points: unknown;
}

export function createRecordLocation(
  trips: Pick<TripRepository, "findDeparture" | "isDriverAssignedToVessel" | "isDriverUsingVessel">,
  store: LocationStore,
  clock: Clock,
) {
  return async function recordLocation(
    command: RecordLocationCommand,
  ): Promise<{ accepted: number; discarded: number }> {
    const parsed = recordLocationInputSchema.safeParse({
      departureId: command.departureId,
      points: command.points,
    });
    if (!parsed.success || !command.driverId.trim()) {
      throw new DomainError("INVALID_LOCATION_INPUT", "Los datos de ubicación son inválidos.");
    }
    const { departureId, points } = parsed.data;

    const departure = await trips.findDeparture(departureId);
    if (!departure) {
      throw new DomainError("DEPARTURE_NOT_FOUND", "No se encontró la salida indicada.");
    }
    if (!(await trips.isDriverAssignedToVessel(command.driverId, departure.vesselId))) {
      throw new DomainError("VESSEL_ACCESS_DENIED", "Esta embarcación no está asignada a ti.");
    }
    if (
      departure.driverId !== command.driverId &&
      trips.isDriverUsingVessel &&
      !(await trips.isDriverUsingVessel(command.driverId, departure.vesselId))
    ) {
      throw new DomainError(
        "VESSEL_NOT_IN_USE",
        "Primero elige esta embarcación con «Usar esta embarcación».",
      );
    }
    // RF-074: al terminar el viaje (o antes de iniciarlo) no se guarda ubicación.
    if (departure.status !== "IN_TRANSIT" || !departure.departedAt) {
      throw new DomainError("DEPARTURE_NOT_IN_TRANSIT", "El viaje no está en tránsito.");
    }

    const now = clock.now().getTime();
    const earliest = departure.departedAt.getTime() - BEFORE_DEPARTURE_TOLERANCE_MS;
    const latest = now + FUTURE_TOLERANCE_MS;
    const valid = points
      .filter((p) => p.recordedAt >= earliest && p.recordedAt <= latest)
      .sort((a, b) => a.recordedAt - b.recordedAt);
    const discarded = points.length - valid.length;
    if (valid.length === 0) return { accepted: 0, discarded };

    // Tope para que nadie llene la tabla: puntos por minuto × minutos de viaje.
    const elapsedMinutes = Math.max(1, Math.ceil((now - departure.departedAt.getTime()) / 60_000));
    const budget = MAX_POINTS_PER_MINUTE * elapsedMinutes;
    const stored = await store.countPoints(departureId);
    if (stored + valid.length > budget) {
      throw new DomainError(
        "LOCATION_RATE_LIMITED",
        "Se están enviando demasiados puntos de ubicación.",
      );
    }

    const accepted = await store.insertPoints(
      departureId,
      valid.map((p) => ({
        latitude: p.latitude,
        longitude: p.longitude,
        accuracyM: p.accuracyMeters,
        speedKmh: p.speedKmh,
        heading: p.heading,
        recordedAt: new Date(p.recordedAt),
      })),
    );
    return { accepted, discarded };
  };
}
