"use client";

import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";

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

export function TripTracker({ departureId }: { departureId: string }) {
  const router = useRouter();
  const [gps, setGps] = useState<GpsState>("waiting");
  const [link, setLink] = useState<LinkState>("ok");
  const [pending, setPending] = useState(0);
  const [sent, setSent] = useState(0);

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
        if (position.timestamp - lastPointAt < MIN_POINT_GAP_MS) return;
        lastPointAt = position.timestamp;
        const { latitude, longitude, accuracy, speed, heading } = position.coords;
        console.log("GPS", position.timestamp);
        queue.push({
          latitude,
          longitude,
          accuracyMeters: accuracy,
          speedKmh: speed != null ? speed * 3.6 : undefined,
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
          setSent((n) => n + batch.length);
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
    window.addEventListener("offline", onOffline);

    return () => {
      stopped = true;
      if (watchId !== undefined) navigator.geolocation.clearWatch(watchId);
      clearInterval(intervalId);
      document.removeEventListener("visibilitychange", onVisibility);
      window.removeEventListener("offline", onOffline);
      void wakeLock?.release();
    };
  }, [departureId, router]);

  const problems: string[] = [];
  if (gps === "denied") problems.push("Sin GPS: permite el acceso a tu ubicación en el navegador.");
  else if (gps === "error") problems.push("Sin GPS: no se recibe tu ubicación. Revisa la señal.");
  if (link === "offline")
    problems.push("Sin conexión: guardando tu ubicación para enviarla al volver.");
  if (link === "expired")
    problems.push("Tu sesión venció. Vuelve a iniciar sesión para seguir compartiendo.");
  if (link === "stopped") problems.push("Se dejó de compartir la ubicación de este viaje.");

  return (
    <div className="border-line space-y-2 rounded-xl border bg-white p-4">
      <p className="text-ink font-bold">
        {gps === "ok" && link === "ok" ? "Compartiendo tu ubicación" : "Revisa tu ubicación"}
      </p>
      {problems.map((text) => (
        <p key={text} role="alert" className="text-sm font-medium text-red-700">
          {text}
        </p>
      ))}
      <p className="text-ink-muted text-xs">
        Enviados: {sent} · Pendientes: {pending}. Deja esta pantalla encendida y abierta durante el
        cruce.
      </p>
    </div>
  );
}
