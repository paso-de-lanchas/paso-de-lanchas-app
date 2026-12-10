import type { DepartureStatus } from "@/domain/departures/departure-state";

const MEXICO_TIME_ZONE = "America/Mexico_City";

const mexicoDateFormatter = new Intl.DateTimeFormat("en-CA", {
  timeZone: MEXICO_TIME_ZONE,
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
});

const mexicoTimeFormatter = new Intl.DateTimeFormat("es-MX", {
  timeZone: MEXICO_TIME_ZONE,
  hour: "2-digit",
  minute: "2-digit",
  hour12: false,
});

export function canStartTrip(status: DepartureStatus): boolean {
  return status === "BOARDING" || status === "BOARDING_CLOSED";
}

export function canFinishTrip(status: DepartureStatus): boolean {
  return status === "IN_TRANSIT";
}

export function elapsedSeconds(departedAt: Date, now: Date): number {
  return Math.max(0, Math.floor((now.getTime() - departedAt.getTime()) / 1000));
}

export function minutesInTransit(departedAt: Date, now: Date): number {
  return Math.floor(elapsedSeconds(departedAt, now) / 60);
}

/** RF-076: el viaje lleva más minutos en tránsito que el máximo configurado. */
export function isTripOverdue(departedAt: Date, now: Date, maxMinutes: number): boolean {
  return minutesInTransit(departedAt, now) > maxMinutes;
}

/** Formatea segundos transcurridos como cronómetro `mm:ss` (sin negativos). */
export function formatTripTimer(totalSeconds: number): string {
  const safe = Number.isFinite(totalSeconds) ? Math.max(0, Math.floor(totalSeconds)) : 0;
  const minutes = Math.floor(safe / 60);
  const seconds = safe % 60;
  return `${String(minutes).padStart(2, "0")}:${String(seconds).padStart(2, "0")}`;
}

/** Etiqueta corta de duración para el historial del chofer (p. ej. "11 min" o "4 min 20 s"). */
export function formatDurationLabel(totalSeconds: number): string {
  const safe = Number.isFinite(totalSeconds) ? Math.max(0, Math.floor(totalSeconds)) : 0;
  if (safe < 60) return `${safe} s`;
  const minutes = Math.floor(safe / 60);
  const seconds = safe % 60;
  if (seconds === 0) return `${minutes} min`;
  return `${minutes} min ${seconds} s`;
}

/**
 * Advierte al chofer antes de terminar si el viaje lleva mucho menos que la duración típica del
 * cruce (`crossing_minutes`): menos del 40 % del tiempo esperado (mínimo 60 s).
 */
export function isTripTooShort(departedAt: Date, now: Date, crossingMinutes: number): boolean {
  if (!Number.isFinite(crossingMinutes) || crossingMinutes <= 0) return false;
  const thresholdSeconds = Math.max(60, Math.round(crossingMinutes * 60 * 0.4));
  return elapsedSeconds(departedAt, now) < thresholdSeconds;
}

/**
 * Inicio (inclusivo) y fin (exclusivo) del día actual en `America/Mexico_City` (UTC-6 todo el año).
 */
export function mexicoCityDayBounds(now: Date): { start: Date; end: Date } {
  const ymd = mexicoDateFormatter.format(now);
  const start = new Date(`${ymd}T00:00:00-06:00`);
  const end = new Date(start.getTime() + 24 * 60 * 60_000);
  return { start, end };
}

/** Hora corta `HH:mm` en zona horaria de México (`America/Mexico_City`). */
export function formatMexicoTime(date: Date): string {
  return mexicoTimeFormatter.format(date);
}
