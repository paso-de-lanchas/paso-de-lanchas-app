"use client";

import { Clock, Navigation, Ship, WifiOff } from "lucide-react";
import { useCallback, useEffect, useState } from "react";

import type { DocksStatusResult } from "@/application/passenger-info/get-docks-status";

const POLL_INTERVAL_MS = 10_000;

interface DocksLiveBoardProps {
  initialStatus: DocksStatusResult;
}

function formatKind(kind: "BOAT" | "FERRY"): string {
  return kind === "FERRY" ? "Transbordador" : "Lancha";
}

function resolveColorSwatch(color: string | null | undefined): string {
  if (!color) return "#0b5e70";
  const normalized = color.trim().toLowerCase();
  if (/^#([0-9a-f]{3}|[0-9a-f]{6})$/i.test(normalized)) return normalized;
  if (normalized.includes("azul")) return "#2f6fb3";
  if (normalized.includes("roj")) return "#c8452b";
  if (normalized.includes("verd")) return "#1e6b3a";
  if (normalized.includes("amarill") || normalized.includes("dorad")) return "#c27803";
  if (normalized.includes("naranj")) return "#c85a17";
  if (normalized.includes("gris")) return "#475569";
  return "#0b5e70";
}

function formatUpdatedAgo(seconds: number): string {
  if (seconds <= 1) return "Actualizado ahora";
  if (seconds < 60) return `Actualizado hace ${seconds} s`;
  const minutes = Math.floor(seconds / 60);
  return `Actualizado hace ${minutes} min`;
}

export function DocksLiveBoard({ initialStatus }: DocksLiveBoardProps) {
  const [status, setStatus] = useState<DocksStatusResult>(initialStatus);
  const [syncError, setSyncError] = useState(false);
  const [secondsAgo, setSecondsAgo] = useState(0);

  const refreshStatus = useCallback(async () => {
    try {
      const response = await fetch("/api/pasajero/muelles", {
        cache: "no-store",
      });
      if (!response.ok) {
        setSyncError(true);
        return;
      }
      const nextStatus = (await response.json()) as DocksStatusResult;
      setStatus(nextStatus);
      setSecondsAgo(0);
      setSyncError(false);
    } catch {
      setSyncError(true);
    }
  }, []);

  useEffect(() => {
    let intervalId: ReturnType<typeof setInterval> | null = null;
    const tickerId = setInterval(() => {
      setSecondsAgo((prev) => prev + 1);
    }, 1_000);

    const startPolling = () => {
      if (intervalId !== null) return;
      intervalId = setInterval(() => {
        if (document.visibilityState === "visible") {
          void refreshStatus();
        }
      }, POLL_INTERVAL_MS);
    };

    const stopPolling = () => {
      if (intervalId !== null) {
        clearInterval(intervalId);
        intervalId = null;
      }
    };

    const handleVisibilityChange = () => {
      if (document.visibilityState === "hidden") {
        stopPolling();
      } else {
        void refreshStatus();
        startPolling();
      }
    };

    if (document.visibilityState === "visible") {
      startPolling();
    }

    document.addEventListener("visibilitychange", handleVisibilityChange);

    return () => {
      stopPolling();
      clearInterval(tickerId);
      document.removeEventListener("visibilitychange", handleVisibilityChange);
    };
  }, [refreshStatus]);

  return (
    <section aria-labelledby="docks-status-heading" className="space-y-3.5">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h2
          id="docks-status-heading"
          className="font-heading text-ink text-lg font-bold tracking-[-0.02em]"
        >
          Muelles ahora
        </h2>

        <span
          suppressHydrationWarning
          className="text-ink-muted inline-flex items-center gap-1.5 text-xs font-medium tabular-nums"
        >
          <Clock className="size-3.5 shrink-0" aria-hidden="true" />
          {formatUpdatedAgo(secondsAgo)}
        </span>
      </div>

      {syncError ? (
        <p
          role="status"
          className="border-warning-ink/25 bg-warning-bg text-warning-ink flex items-center gap-2 rounded-xl border px-3.5 py-2.5 text-xs font-medium"
        >
          <WifiOff className="size-4 shrink-0" aria-hidden="true" />
          <span>Sin conexión reciente; mostrando la última lectura disponible.</span>
        </p>
      ) : null}

      <div className="grid gap-4 sm:grid-cols-2">
        {status.docks.map((dock) => {
          const isBoarding = dock.boarding.length > 0;
          return (
            <article
              key={dock.dockId}
              className="border-line flex flex-col justify-between gap-3.5 rounded-2xl border bg-white p-4 shadow-[0_1px_2px_rgb(15_36_51/0.05)]"
            >
              <header className="flex items-center justify-between gap-2">
                <h3 className="font-heading text-ink text-[17px] font-bold tracking-[-0.01em]">
                  Muelle {dock.dockName}
                </h3>
                <span
                  className={
                    isBoarding
                      ? "bg-success-bg text-success-ink rounded-full px-2.5 py-0.5 text-xs font-bold"
                      : "bg-surface text-ink-muted rounded-full px-2.5 py-0.5 text-xs font-bold"
                  }
                >
                  {isBoarding ? "Abordando" : "Sin abordaje"}
                </span>
              </header>

              {isBoarding ? (
                <div className="space-y-3.5">
                  {dock.boarding.map((vessel) => {
                    const occupancyPercent =
                      vessel.passengerCapacity > 0
                        ? Math.min(
                            100,
                            Math.round((vessel.occupiedSeats / vessel.passengerCapacity) * 100),
                          )
                        : 0;

                    return (
                      <div key={vessel.departureId} className="space-y-3">
                        <div className="flex items-center gap-3">
                          {vessel.vesselPhotoUrl ? (
                            // eslint-disable-next-line @next/next/no-img-element
                            <img
                              src={vessel.vesselPhotoUrl}
                              alt={vessel.vesselName}
                              className="border-line size-11 shrink-0 rounded-xl border object-cover"
                            />
                          ) : (
                            <span
                              aria-hidden="true"
                              className="flex size-11 shrink-0 items-center justify-center rounded-xl text-white shadow-xs"
                              style={{ backgroundColor: resolveColorSwatch(vessel.vesselColor) }}
                            >
                              <Ship className="size-5" />
                            </span>
                          )}
                          <div className="min-w-0 flex-1">
                            <p className="font-heading text-ink truncate text-[15px] font-bold">
                              {vessel.vesselName}
                              {vessel.vesselColor ? (
                                <span className="text-ink-muted font-sans text-xs font-normal">
                                  {" "}
                                  · {vessel.vesselColor}
                                </span>
                              ) : null}
                            </p>
                            <p className="text-ink-muted truncate text-xs">
                              <span className="text-brand font-semibold">
                                {formatKind(vessel.vesselKind)}
                              </span>
                              {vessel.driverName ? ` · Chofer: ${vessel.driverName}` : ""}
                            </p>
                          </div>
                        </div>

                        <div className="space-y-1.5">
                          <div className="flex items-center justify-between text-xs">
                            <span className="text-ink-muted">Ocupación</span>
                            <span className="text-ink font-bold tabular-nums">
                              {vessel.occupiedSeats} / {vessel.passengerCapacity} lugares
                            </span>
                          </div>
                          <div
                            aria-hidden="true"
                            className="bg-line/70 h-2.5 w-full overflow-hidden rounded-full"
                          >
                            <div
                              className="bg-brand-accent h-full rounded-full transition-[width] duration-300"
                              style={{ width: `${occupancyPercent}%` }}
                            />
                          </div>
                          <p className="text-ink text-xs tabular-nums">
                            Sale al llenarse · estimado{" "}
                            <strong className="font-bold">{vessel.estimatedDepartureLabel}</strong>
                          </p>
                        </div>
                      </div>
                    );
                  })}
                </div>
              ) : (
                <p className="border-line text-ink-muted rounded-xl border border-dashed p-3 text-xs">
                  Ninguna embarcación abordando en este momento.
                </p>
              )}

              <div className="border-line border-t pt-2.5 text-xs">
                {dock.inbound.length > 0 ? (
                  <div className="space-y-1.5">
                    {dock.inbound.map((vessel) => (
                      <p
                        key={vessel.departureId}
                        className="text-ink-muted flex items-center gap-1.5 tabular-nums"
                      >
                        <Navigation
                          className="text-brand-accent size-3.5 shrink-0"
                          aria-hidden="true"
                        />
                        <span>
                          En camino: <strong className="text-ink">{vessel.vesselName}</strong> ·
                          llega en {vessel.estimatedArrivalLabel}
                        </span>
                      </p>
                    ))}
                  </div>
                ) : (
                  <p className="text-ink-muted">Sin otra embarcación en camino por ahora</p>
                )}
              </div>
            </article>
          );
        })}
      </div>
    </section>
  );
}
