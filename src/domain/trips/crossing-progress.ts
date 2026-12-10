/**
 * Progreso aproximado del cruce y proyección de la ruta real (OpenStreetMap) para el mini mapa
 * ligero del chofer (0 datos móviles extra; funciona incluso si se cae la señal).
 */
import { CROSSING_ROUTE_POINTS } from "@/domain/map/crossing-route";
import { distanceMeters, isValidPoint, type GeoPoint } from "@/domain/map/live-position";

const MIN_SPEED_KMH = 2;

export interface CrossingProgress {
  /** Avance normalizado de 0 a 1 a lo largo del cruce. */
  ratio: number;
  /** Porcentaje entero de 0 a 100. */
  percent: number;
  /** Minutos aproximados que faltan para llegar al muelle destino. */
  remainingMinutes: number | null;
  /** "GPS" si se calculó con la coordenada real del chofer; "SCHEDULE" si usa duración típica. */
  basis: "GPS" | "SCHEDULE";
}

export interface SvgRoutePoint {
  x: number;
  y: number;
}

export function getOrderedRoutePoints(reverse: boolean): readonly GeoPoint[] {
  return reverse ? [...CROSSING_ROUTE_POINTS].reverse() : CROSSING_ROUTE_POINTS;
}

/**
 * Proyecta una coordenada sobre el trazo real del cruce y devuelve el avance normalizado [0, 1].
 */
export function projectPointOntoRoute(position: GeoPoint, reverse = false): number {
  const points = getOrderedRoutePoints(reverse);
  if (points.length < 2) return 0;

  let totalLength = 0;
  const lengths: number[] = [];
  for (let i = 0; i < points.length - 1; i++) {
    const len = Math.hypot(
      points[i + 1].latitude - points[i].latitude,
      points[i + 1].longitude - points[i].longitude,
    );
    lengths.push(len);
    totalLength += len;
  }
  if (totalLength <= 0) return 0;

  let bestDistanceSq = Number.POSITIVE_INFINITY;
  let bestAlong = 0;
  let traversed = 0;

  for (let i = 0; i < points.length - 1; i++) {
    const a = points[i];
    const b = points[i + 1];
    const abLat = b.latitude - a.latitude;
    const abLon = b.longitude - a.longitude;
    const abLenSq = abLat * abLat + abLon * abLon;

    const t =
      abLenSq > 0
        ? Math.min(
            1,
            Math.max(
              0,
              ((position.latitude - a.latitude) * abLat +
                (position.longitude - a.longitude) * abLon) /
                abLenSq,
            ),
          )
        : 0;

    const projLat = a.latitude + abLat * t;
    const projLon = a.longitude + abLon * t;
    const dLat = position.latitude - projLat;
    const dLon = position.longitude - projLon;
    const distSq = dLat * dLat + dLon * dLon;

    if (distSq < bestDistanceSq) {
      bestDistanceSq = distSq;
      bestAlong = traversed + lengths[i] * t;
    }
    traversed += lengths[i];
  }

  return Math.min(1, Math.max(0, bestAlong / totalLength));
}

/**
 * Calcula el avance del cruce (porcentaje y minutos restantes) a partir del GPS del chofer o,
 * mientras llega la primera coordenada, con la duración típica (`crossing_minutes`).
 */
export function calculateCrossingProgress(input: {
  position: GeoPoint | null;
  originDockCode: string;
  departedAt: Date | null;
  crossingMinutes: number;
  speedKmh?: number | null;
  now: Date;
}): CrossingProgress {
  const reverse = input.originDockCode.trim().toUpperCase() === "VAL";
  const route = getOrderedRoutePoints(reverse);
  const destination = route[route.length - 1];

  if (input.position && isValidPoint(input.position)) {
    const ratio = projectPointOntoRoute(input.position, reverse);
    const percent = Math.round(ratio * 100);

    let remainingMinutes: number | null = null;
    if (
      input.speedKmh != null &&
      Number.isFinite(input.speedKmh) &&
      input.speedKmh >= MIN_SPEED_KMH
    ) {
      const remainingMeters = distanceMeters(input.position, destination);
      remainingMinutes = Math.max(0, Math.ceil((remainingMeters / 1000 / input.speedKmh) * 60));
    } else if (input.crossingMinutes > 0) {
      remainingMinutes = Math.max(0, Math.ceil((1 - ratio) * input.crossingMinutes));
    }

    return { ratio, percent, remainingMinutes, basis: "GPS" };
  }

  if (input.departedAt && input.crossingMinutes > 0) {
    const elapsedMinutes = Math.max(0, (input.now.getTime() - input.departedAt.getTime()) / 60_000);
    // Sin GPS real no asumimos 100 % para no sugerir llegada antes de tiempo.
    const ratio = Math.min(0.95, elapsedMinutes / input.crossingMinutes);
    const percent = Math.round(ratio * 100);
    const remainingMinutes = Math.max(0, Math.ceil(input.crossingMinutes - elapsedMinutes));
    return { ratio, percent, remainingMinutes, basis: "SCHEDULE" };
  }

  return {
    ratio: 0,
    percent: 0,
    remainingMinutes: input.crossingMinutes > 0 ? input.crossingMinutes : null,
    basis: "SCHEDULE",
  };
}

/**
 * Proyecta los puntos reales de `CROSSING_ROUTE_POINTS` en un lienzo SVG horizontal
 * (origen a la izquierda, destino a la derecha), conservando la curva real del trazo.
 */
export function projectRouteToSvg(
  reverse: boolean,
  width: number,
  height: number,
  paddingX = 24,
  paddingY = 16,
): SvgRoutePoint[] {
  const points = getOrderedRoutePoints(reverse);
  const start = points[0];
  const end = points[points.length - 1];

  const dx = end.longitude - start.longitude;
  const dy = end.latitude - start.latitude;
  const axisLen = Math.hypot(dx, dy) || 1;
  const ux = dx / axisLen;
  const uy = dy / axisLen;
  // Vector perpendicular para conservar la ligera curvatura lateral del trazo real.
  const px = -uy;
  const py = ux;

  const projected = points.map((pt) => {
    const relX = pt.longitude - start.longitude;
    const relY = pt.latitude - start.latitude;
    return {
      along: (relX * ux + relY * uy) / axisLen,
      across: (relX * px + relY * py) / axisLen,
    };
  });

  const maxAcross = Math.max(0.05, ...projected.map((p) => Math.abs(p.across)));
  const usableW = Math.max(1, width - paddingX * 2);
  const usableH = Math.max(1, height - paddingY * 2);
  const midY = height / 2;

  return projected.map((p) => ({
    x: Number((paddingX + Math.min(1, Math.max(0, p.along)) * usableW).toFixed(1)),
    y: Number((midY - (p.across / maxAcross) * (usableH * 0.35)).toFixed(1)),
  }));
}

/** Devuelve el punto `(x, y)` sobre la polilínea SVG correspondiente a `ratio` en [0, 1]. */
export function interpolateSvgPoint(
  svgPoints: readonly SvgRoutePoint[],
  ratio: number,
): SvgRoutePoint {
  if (svgPoints.length === 0) return { x: 0, y: 0 };
  if (svgPoints.length === 1) return svgPoints[0];

  const clamped = Math.min(1, Math.max(0, ratio));
  const segments: Array<{ from: SvgRoutePoint; to: SvgRoutePoint; len: number }> = [];
  let total = 0;

  for (let i = 0; i < svgPoints.length - 1; i++) {
    const from = svgPoints[i];
    const to = svgPoints[i + 1];
    const len = Math.hypot(to.x - from.x, to.y - from.y);
    segments.push({ from, to, len });
    total += len;
  }

  if (total <= 0) return svgPoints[0];

  const target = clamped * total;
  let traversed = 0;

  for (const seg of segments) {
    if (traversed + seg.len >= target || seg === segments[segments.length - 1]) {
      const localT = seg.len > 0 ? Math.min(1, Math.max(0, (target - traversed) / seg.len)) : 0;
      return {
        x: Number((seg.from.x + (seg.to.x - seg.from.x) * localT).toFixed(1)),
        y: Number((seg.from.y + (seg.to.y - seg.from.y) * localT).toFixed(1)),
      };
    }
    traversed += seg.len;
  }

  return svgPoints[svgPoints.length - 1];
}
