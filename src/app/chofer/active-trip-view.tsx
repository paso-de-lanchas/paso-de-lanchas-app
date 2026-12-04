"use client";

import { AlertTriangle, Car, LoaderCircle, Smartphone, Square } from "lucide-react";
import { useCallback, useEffect, useState, useTransition } from "react";

import type { DriverVesselView } from "@/application/trips/driver-views";
import type { GeoPoint } from "@/domain/map/live-position";
import {
  elapsedSeconds,
  formatTripTimer,
  isTripOverdue,
  isTripTooShort,
} from "@/domain/trips/trip-rules";

import { finishTripAction, type FinishedTripSummary } from "./actions";
import { CrossingMiniMap } from "./crossing-mini-map";
import { TripTracker } from "./trip-tracker";

interface ActiveTripViewProps {
  vessel: DriverVesselView;
  crossingMinutes: number;
  maxTripMinutes: number;
  serverNowIso: string;
  onFinished: (summary: FinishedTripSummary) => void;
}

export function ActiveTripView({
  vessel,
  crossingMinutes,
  maxTripMinutes,
  serverNowIso,
  onFinished,
}: ActiveTripViewProps) {
  const departure = vessel.departure;
  const [nowMs, setNowMs] = useState(() => new Date(serverNowIso).getTime());
  const [position, setPosition] = useState<(GeoPoint & { speedKmh?: number }) | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  useEffect(() => {
    const id = setInterval(() => setNowMs(Date.now()), 1000);
    return () => clearInterval(id);
  }, []);

  const handlePositionUpdate = useCallback((next: GeoPoint & { speedKmh?: number }) => {
    setPosition(next);
  }, []);

  if (!departure) return null;

  const departedAt = departure.departedAtIso ? new Date(departure.departedAtIso) : null;
  const nowDate = new Date(nowMs);
  const elapsedSec = departedAt ? elapsedSeconds(departedAt, nowDate) : 0;
  const overdue = departedAt ? isTripOverdue(departedAt, nowDate, maxTripMinutes) : false;

  const totalVehicles = departure.vehicleCapacities.reduce((acc, v) => acc + v.occupied, 0);

  function handleFinish() {
    if (!departure) return;
    const liveNow = new Date();
    const liveElapsed = departedAt ? elapsedSeconds(departedAt, liveNow) : elapsedSec;
    const tooShort = departedAt ? isTripTooShort(departedAt, liveNow, crossingMinutes) : false;

    const confirmMessage = tooShort
      ? `El viaje lleva solo ${formatTripTimer(liveElapsed)} (el cruce típico dura ~${crossingMinutes} min). ¿Seguro que ya llegaste al muelle de ${departure.destinationDockName}? Al terminar se dejará de compartir tu ubicación y se abrirá tu salida de regreso.`
      : `¿Terminar el viaje en el muelle de ${departure.destinationDockName}? Se dejará de compartir tu ubicación y se creará la salida de regreso.`;

    if (!window.confirm(confirmMessage)) return;

    setError(null);
    startTransition(async () => {
      const result = await finishTripAction(departure.id);
      if (!result.ok) {
        setError(result.message);
        return;
      }
      onFinished(result.summary);
    });
  }

  return (
    <div className="flex flex-1 flex-col gap-4">
      <header className="flex items-center justify-between gap-3">
        <h1 className="font-heading text-brand text-2xl leading-tight font-bold tracking-[-0.02em]">
          Viaje en tránsito
        </h1>
        <span className="bg-brand-accent shrink-0 rounded-full px-3 py-1 text-xs font-bold text-white">
          En tránsito
        </span>
      </header>

      {/* Tarjeta azul principal con cronómetro grande */}
      <section
        aria-label="Resumen del viaje en tránsito"
        className="bg-brand flex flex-col items-center gap-1.5 rounded-[22px] px-5 py-6 text-center text-white shadow-[0_6px_20px_rgb(11_60_93/0.22)]"
      >
        <p className="text-[15px] font-medium text-[#cfe3ec]">
          {vessel.name} · {departure.originDockName} → {departure.destinationDockName}
        </p>
        <p
          aria-live="off"
          className="font-heading text-[60px] leading-none font-bold tracking-[-0.02em] tabular-nums sm:text-[64px]"
        >
          {formatTripTimer(elapsedSec)}
        </p>
        <p className="text-[15px] text-[#cfe3ec] tabular-nums">
          tiempo de viaje · {departure.occupiedSeats}{" "}
          {departure.occupiedSeats === 1 ? "pasajero" : "pasajeros"} a bordo
        </p>
        {vessel.kind === "FERRY" && totalVehicles > 0 && (
          <p className="mt-0.5 inline-flex items-center gap-1.5 rounded-full bg-white/12 px-3 py-0.5 text-xs font-semibold text-white tabular-nums">
            <Car className="size-3.5 shrink-0" aria-hidden="true" />
            {totalVehicles} {totalVehicles === 1 ? "vehículo" : "vehículos"} a bordo
          </p>
        )}
      </section>

      {/* Alerta si supera max_trip_minutes */}
      {overdue && (
        <div
          role="alert"
          aria-label="Alerta de duración del viaje"
          className="bg-danger-bg text-danger-ink flex items-start gap-3 rounded-2xl border-2 border-[#a32020] p-4"
        >
          <AlertTriangle className="mt-0.5 size-6 shrink-0" aria-hidden="true" />
          <div className="space-y-0.5">
            <p className="text-base font-bold">
              Viaje supera el tiempo máximo ({maxTripMinutes} min)
            </p>
            <p className="text-sm leading-snug">
              Si ya llegaste al muelle de {departure.destinationDockName}, presiona «Terminar
              viaje». Si hubo algún incidente, avisa al administrador del muelle.
            </p>
          </div>
        </div>
      )}

      {/* Estado real del GPS + cola sin conexión + Wake Lock */}
      <TripTracker
        departureId={departure.id}
        nowMs={nowMs}
        onPositionUpdate={handlePositionUpdate}
      />

      {/* Mini mapa ligero del recorrido (SVG puro, sin datos móviles extra) */}
      <CrossingMiniMap
        originDockCode={departure.originDockCode}
        originDockName={departure.originDockName}
        destinationDockName={departure.destinationDockName}
        departedAtIso={departure.departedAtIso}
        crossingMinutes={crossingMinutes}
        position={position}
        nowMs={nowMs}
      />

      {/* Nota de Wake Lock */}
      <p className="text-ink-muted flex items-center gap-2.5 px-1 text-sm">
        <Smartphone className="size-4 shrink-0" aria-hidden="true" />
        La pantalla se mantiene encendida durante el viaje. No cierres la app.
      </p>

      {error && (
        <p
          role="alert"
          aria-label="Error al terminar viaje"
          className="bg-danger-bg text-danger-ink rounded-2xl border border-[#a32020]/40 p-3.5 text-sm font-bold"
        >
          {error}
        </p>
      )}

      {/* Botón rojo grande para terminar el viaje */}
      <div className="mt-auto space-y-2 pt-2">
        <button
          type="button"
          onClick={handleFinish}
          disabled={pending}
          aria-busy={pending}
          className="pressable flex min-h-16 w-full cursor-pointer touch-manipulation items-center justify-center gap-2.5 rounded-2xl bg-[#a32020] px-5 text-xl font-bold text-white shadow-[0_4px_14px_rgb(163_32_32/0.3)] transition-colors duration-150 outline-none hover:bg-[#861919] focus-visible:ring-4 focus-visible:ring-[#a32020]/40 disabled:cursor-not-allowed disabled:opacity-60"
        >
          {pending ? (
            <LoaderCircle className="size-6 shrink-0 animate-spin" aria-hidden="true" />
          ) : (
            <Square className="size-5 shrink-0 fill-current" aria-hidden="true" />
          )}
          {pending ? "Terminando…" : "Terminar viaje"}
        </button>
        <p className="text-ink-muted text-center text-xs">
          Termina el viaje solo al llegar al muelle de {departure.destinationDockName}.
        </p>
      </div>
    </div>
  );
}
