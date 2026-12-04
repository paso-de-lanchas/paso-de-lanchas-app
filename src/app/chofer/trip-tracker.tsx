"use client";

import { AlertTriangle, MapPinOff, Radio, WifiOff } from "lucide-react";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";

import type { GeoPoint } from "@/domain/map/live-position";

const SEND_EVERY_MS = 4000;
const MIN_POINT_GAP_MS = 3000;
const MAX_QUEUE = 500;
const BATCH_SIZE = 50;
const RATE_LIMIT_PAUSE_MS = 30_000;

type Point = {
  latitude: number;
  longitude: number;
  accuracyMeters?: number;
  speedKmh?: number;
  heading?: number;
  recordedAt: number;
};

type GpsState = "waiting" | "ok" | "denied" | "error";
type LinkState = "ok" | "offline" | "expired" | "stopped";

export interface TripTrackerProps {
  departureId: string;
  /** Reloj en ms provisto por la vista padre (actualizado cada 1 s) para "último envío hace N s". */
  nowMs: number;
  /** Notifica la última coordenada válida al mini mapa del recorrido. */
  onPositionUpdate?: (position: GeoPoint & { speedKmh?: number }) => void;
}

export function TripTracker({ departureId, nowMs, onPositionUpdate }: TripTrackerProps) {
  const router = useRouter();
  const [gps, setGps] = useState<GpsState>("waiting");
  const [link, setLink] = useState<LinkState>("ok");
  const [pending, setPending] = useState(0);
  const [lastSentAt, setLastSentAt] = useState<number | null>(null);

  const onPositionUpdateRef = useRef(onPositionUpdate);
  useEffect(() => {
    onPositionUpdateRef.current = onPositionUpdate;
  }, [onPositionUpdate]);

  useEffect(() => {
    const queue: Point[] = [];
    let lastPointAt = 0;
    let sending = false;
    let pausedUntil = 0;
    let stopped = false;
    let wakeLock: WakeLockSentinel | null = null;

    // 1) GPS: cada lectura entra a la cola (como mínimo cada 3 s).
    const watchId = navigator.geolocation?.watchPosition(
      (position) => {
        setGps("ok");
        const { latitude, longitude, accuracy, speed, heading } = position.coords;
        const speedKmh = speed != null && !Number.isNaN(speed) ? speed * 3.6 : undefined;
        onPositionUpdateRef.current?.({ latitude, longitude, speedKmh });

        if (position.timestamp - lastPointAt < MIN_POINT_GAP_MS) return;
        lastPointAt = position.timestamp;
        queue.push({
          latitude,
          longitude,
          accuracyMeters: accuracy,
          speedKmh,
          heading: heading != null && !Number.isNaN(heading) ? heading : undefined,
          recordedAt: position.timestamp,
        });
        if (queue.length > MAX_QUEUE) queue.splice(0, queue.length - MAX_QUEUE);
        setPending(queue.length);
      },
      (error) => setGps(error.code === error.PERMISSION_DENIED ? "denied" : "error"),
      { enableHighAccuracy: true, maximumAge: 2000, timeout: 15_000 },
    );
    if (watchId === undefined) {
      // Sin geolocalización en el navegador. Se avisa en un callback, no directo en el efecto.
      queueMicrotask(() => {
        if (!stopped) setGps("error");
      });
    }

    // 2) Envío por lotes cada 4 s.
    async function flush() {
      if (stopped || sending || queue.length === 0 || Date.now() < pausedUntil) return;
      sending = true;
      const batch = queue.slice(0, BATCH_SIZE);
      try {
        const response = await fetch("/api/chofer/ubicacion", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ departureId, points: batch }),
        });
        if (response.ok) {
          queue.splice(0, batch.length);
          setLink("ok");
          setLastSentAt(Date.now());
        } else if (response.status === 401) {
          stopped = true;
          setLink("expired");
        } else if (response.status === 429) {
          pausedUntil = Date.now() + RATE_LIMIT_PAUSE_MS;
        } else if (response.status >= 400 && response.status < 500) {
          // Error permanente (400, 403, 404, 409): reintentar no sirve.
          stopped = true;
          queue.length = 0;
          setLink("stopped");
          if (response.status === 409) router.refresh(); // el viaje ya no está en tránsito
        } else {
          setLink("offline"); // 5xx: se conserva la cola
        }
      } catch {
        setLink("offline"); // sin red: se conserva la cola
      } finally {
        sending = false;
        setPending(queue.length);
      }
    }
    const intervalId = setInterval(() => void flush(), SEND_EVERY_MS);

    // 3) Pantalla encendida. El navegador suelta el bloqueo al pasar a segundo plano.
    async function requestWakeLock() {
      try {
        wakeLock = (await navigator.wakeLock?.request("screen")) ?? null;
      } catch {
        // No todos los navegadores lo permiten; el chofer debe dejar la pantalla encendida.
      }
    }
    function onVisibility() {
      if (document.visibilityState === "visible") void requestWakeLock();
    }
    void requestWakeLock();
    document.addEventListener("visibilitychange", onVisibility);

    const onOffline = () => setLink((current) => (current === "ok" ? "offline" : current));
    const onOnline = () => void flush();
    window.addEventListener("offline", onOffline);
    window.addEventListener("online", onOnline);

    return () => {
      stopped = true;
      if (watchId !== undefined) navigator.geolocation.clearWatch(watchId);
      clearInterval(intervalId);
      document.removeEventListener("visibilitychange", onVisibility);
      window.removeEventListener("offline", onOffline);
      window.removeEventListener("online", onOnline);
      void wakeLock?.release();
    };
  }, [departureId, router]);

  const secondsSinceLastSent =
    lastSentAt !== null ? Math.max(0, Math.floor((nowMs - lastSentAt) / 1000)) : null;

  const queueBadge =
    pending > 0 ? (
      <p className="mt-1.5 inline-flex items-center rounded-full bg-black/10 px-2.5 py-0.5 text-xs font-bold tabular-nums">
        Cola sin conexión: {pending} {pending === 1 ? "punto" : "puntos"}
      </p>
    ) : null;

  if (link === "expired") {
    return (
      <div
        role="alert"
        aria-label="Sesión vencida"
        className="bg-danger-bg text-danger-ink flex items-start gap-3 rounded-2xl border-2 border-[#a32020] p-4"
      >
        <AlertTriangle className="mt-0.5 size-6 shrink-0" aria-hidden="true" />
        <div className="space-y-0.5">
          <p className="text-base font-bold">Tu sesión venció</p>
          <p className="text-sm">
            Vuelve a iniciar sesión para seguir compartiendo tu ubicación con los pasajeros.
          </p>
        </div>
      </div>
    );
  }

  if (link === "stopped") {
    return (
      <div
        role="alert"
        aria-label="Ubicación detenida"
        className="bg-warning-bg text-warning-ink flex items-start gap-3 rounded-2xl border-2 border-[#9a5b00] p-4"
      >
        <AlertTriangle className="mt-0.5 size-6 shrink-0" aria-hidden="true" />
        <div className="space-y-0.5">
          <p className="text-base font-bold">Se dejó de compartir la ubicación</p>
          <p className="text-sm">El viaje ya no está activo o cambió de estado en el servidor.</p>
        </div>
      </div>
    );
  }

  if (gps === "denied") {
    return (
      <div
        role="alert"
        aria-label="Permiso de ubicación denegado"
        className="bg-danger-bg text-danger-ink flex items-start gap-3 rounded-2xl border-2 border-[#a32020] p-4"
      >
        <MapPinOff className="mt-0.5 size-6 shrink-0" aria-hidden="true" />
        <div className="space-y-1">
          <p className="text-base font-bold">Permiso de ubicación denegado</p>
          <p className="text-sm leading-snug">
            Para que los pasajeros vean la lancha en el mapa, abre los ajustes del navegador (o el
            ícono del candado en la barra de direcciones), permite <strong>Ubicación</strong> para
            este sitio y recarga la pantalla.
          </p>
        </div>
      </div>
    );
  }

  if (gps === "error" || link === "offline") {
    return (
      <div
        role="alert"
        aria-label="Sin señal de GPS o de datos"
        className="bg-warning-bg text-warning-ink flex items-start gap-3 rounded-2xl border-2 border-[#9a5b00] p-4"
      >
        <WifiOff className="mt-0.5 size-6 shrink-0" aria-hidden="true" />
        <div className="space-y-0.5">
          <p className="text-base font-bold">Sin señal de GPS o de datos</p>
          <p className="text-sm leading-snug">
            Los pasajeros ven tu última ubicación. Se enviará de nuevo en cuanto regrese la señal.
          </p>
          {queueBadge}
        </div>
      </div>
    );
  }

  if (gps === "ok") {
    return (
      <div
        role="status"
        aria-label="Estado de ubicación"
        className="bg-success-bg text-success-ink flex items-center gap-3 rounded-2xl p-4"
      >
        <span
          aria-hidden="true"
          className="live-dot-pulse size-3.5 shrink-0 rounded-full bg-[#1e6b3a]"
        />
        <div className="min-w-0 flex-1 space-y-0.5">
          <p className="text-base font-bold">Compartiendo tu ubicación</p>
          <p className="text-sm tabular-nums">
            {secondsSinceLastSent !== null
              ? `GPS activo · último envío hace ${secondsSinceLastSent} s`
              : "GPS activo · enviando ubicación…"}
          </p>
          {queueBadge}
        </div>
      </div>
    );
  }

  // gps === "waiting" && link === "ok"
  return (
    <div
      role="status"
      aria-label="Estado de ubicación"
      className="border-line text-ink flex items-center gap-3 rounded-2xl border bg-white p-4"
    >
      <Radio className="text-brand-accent size-5 shrink-0" aria-hidden="true" />
      <div className="space-y-0.5">
        <p className="text-base font-bold">Activando señal de GPS…</p>
        <p className="text-ink-muted text-sm">
          Permite el acceso a tu ubicación si el navegador lo solicita.
        </p>
      </div>
    </div>
  );
}
