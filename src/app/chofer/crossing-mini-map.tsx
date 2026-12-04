"use client";

import { Navigation } from "lucide-react";

import type { GeoPoint } from "@/domain/map/live-position";
import {
  calculateCrossingProgress,
  interpolateSvgPoint,
  projectRouteToSvg,
} from "@/domain/trips/crossing-progress";

interface CrossingMiniMapProps {
  originDockCode: string;
  originDockName: string;
  destinationDockName: string;
  departedAtIso: string | null;
  crossingMinutes: number;
  position: (GeoPoint & { speedKmh?: number }) | null;
  nowMs: number;
}

const SVG_WIDTH = 280;
const SVG_HEIGHT = 76;

/**
 * Mini mapa ligero del recorrido del cruce en SVG puro a partir del trazo real de OpenStreetMap.
 * No descarga mosaicos ni consume datos móviles extra, y sigue funcionando si cae la señal.
 */
export function CrossingMiniMap({
  originDockCode,
  originDockName,
  destinationDockName,
  departedAtIso,
  crossingMinutes,
  position,
  nowMs,
}: CrossingMiniMapProps) {
  const reverse = originDockCode.trim().toUpperCase() === "VAL";
  const departedAt = departedAtIso ? new Date(departedAtIso) : null;
  const progress = calculateCrossingProgress({
    position,
    originDockCode,
    departedAt,
    crossingMinutes,
    speedKmh: position?.speedKmh ?? null,
    now: new Date(nowMs),
  });

  const routePoints = projectRouteToSvg(reverse, SVG_WIDTH, SVG_HEIGHT, 24, 16);
  const fullPolyline = routePoints.map((p) => `${p.x},${p.y}`).join(" ");
  const boatPoint = interpolateSvgPoint(routePoints, progress.ratio);
  const originPoint = routePoints[0];
  const destPoint = routePoints[routePoints.length - 1];

  const remainingLabel =
    progress.remainingMinutes === null
      ? null
      : progress.remainingMinutes === 0
        ? "Por llegar"
        : `quedan ~${progress.remainingMinutes} min`;

  return (
    <section
      aria-label="Progreso del cruce"
      className="border-line rounded-2xl border bg-white p-4 shadow-2xs"
    >
      <div className="mb-2 flex items-baseline justify-between gap-2">
        <p className="text-ink flex items-center gap-1.5 text-sm font-bold">
          <Navigation className="text-brand-accent size-4 shrink-0" aria-hidden="true" />
          Recorrido del cruce
        </p>
        <p className="text-brand text-sm font-bold tabular-nums">
          {progress.percent}%{remainingLabel ? ` · ${remainingLabel}` : ""}
        </p>
      </div>

      <div className="bg-surface/80 overflow-hidden rounded-xl px-2 py-1.5">
        <svg
          viewBox={`0 0 ${SVG_WIDTH} ${SVG_HEIGHT}`}
          role="img"
          className="h-[76px] w-full"
          preserveAspectRatio="xMidYMid meet"
        >
          <title>{`Avance del cruce: ${progress.percent}% de ${originDockName} a ${destinationDockName}`}</title>

          {/* Fondo suave del río */}
          <rect x="0" y="14" width={SVG_WIDTH} height={SVG_HEIGHT - 28} rx="12" fill="#E3F0F5" />

          {/* Trazo completo punteado */}
          <polyline
            points={fullPolyline}
            fill="none"
            stroke="#8FA3B1"
            strokeWidth="3.5"
            strokeLinecap="round"
            strokeLinejoin="round"
            strokeDasharray="5 5"
          />

          {/* Muelle de origen */}
          <circle
            cx={originPoint.x}
            cy={originPoint.y}
            r="6"
            fill="#0B3C5D"
            stroke="#FFFFFF"
            strokeWidth="2"
          />

          {/* Muelle de destino */}
          <circle
            cx={destPoint.x}
            cy={destPoint.y}
            r="6"
            fill="#1E6B3A"
            stroke="#FFFFFF"
            strokeWidth="2"
          />

          {/* Posición actual del chofer */}
          <circle
            cx={boatPoint.x}
            cy={boatPoint.y}
            r="12"
            fill="#0B5E70"
            fillOpacity="0.2"
            className="vessel-marker-pulse"
          />
          <circle
            cx={boatPoint.x}
            cy={boatPoint.y}
            r="7.5"
            fill="#0B5E70"
            stroke="#FFFFFF"
            strokeWidth="2.5"
          />
        </svg>

        <div className="text-ink-muted mt-1 flex items-center justify-between gap-2 px-1 text-xs font-bold">
          <span className="truncate">{originDockName}</span>
          <span className="text-brand-accent shrink-0 text-[11px] font-normal">
            {progress.basis === "GPS" ? "Por GPS" : "Estimado"}
          </span>
          <span className="truncate text-right">{destinationDockName}</span>
        </div>
      </div>
    </section>
  );
}
