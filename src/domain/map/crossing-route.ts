/**
 * Coordenadas reales (OpenStreetMap) de los muelles y el trazo del cruce del río Coatzacoalcos
 * entre Coatzacoalcos y Villa Allende (way 291383391).
 * Compartido entre el mapa en vivo y los scripts de simulación/demo.
 */
import type { GeoPoint } from "./live-position";

/** Coordenadas de las terminales de lanchas (OpenStreetMap). */
export const DOCK_COORDINATES = {
  COA: { latitude: 18.145843, longitude: -94.41069 },
  VAL: { latitude: 18.149288, longitude: -94.406965 },
} as const satisfies Record<"COA" | "VAL", GeoPoint>;

/** Coordenadas de los atracaderos del transbordador (OpenStreetMap). */
export const FERRY_BERTH_COORDINATES = {
  COA: { latitude: 18.145378, longitude: -94.41059 },
  VAL: { latitude: 18.149484, longitude: -94.40729 },
} as const satisfies Record<"COA" | "VAL", GeoPoint>;

/** Trazo real del cruce en OpenStreetMap (way 291383391), de Coatzacoalcos a Villa Allende. */
export const CROSSING_ROUTE_POINTS: readonly GeoPoint[] = [
  { latitude: 18.145378, longitude: -94.41059 },
  { latitude: 18.145419, longitude: -94.410212 },
  { latitude: 18.145524, longitude: -94.410001 },
  { latitude: 18.145707, longitude: -94.409847 },
  { latitude: 18.14604, longitude: -94.409578 },
  { latitude: 18.146376, longitude: -94.40934 },
  { latitude: 18.147767, longitude: -94.408435 },
  { latitude: 18.149391, longitude: -94.407338 },
  { latitude: 18.149484, longitude: -94.40729 },
] as const;

const toRad = (deg: number) => (deg * Math.PI) / 180;
const toDeg = (rad: number) => (rad * 180) / Math.PI;

/**
 * Rumbo inicial (bearing en grados, 0° = norte, sentido horario) de `from` hacia `to`.
 * Se usa para girar el mapa y que la ruta de cruce se vea vertical (Coatzacoalcos abajo,
 * Villa Allende arriba).
 */
export function calculateBearing(from: GeoPoint, to: GeoPoint): number {
  const lat1 = toRad(from.latitude);
  const lat2 = toRad(to.latitude);
  const dLon = toRad(to.longitude - from.longitude);

  const y = Math.sin(dLon) * Math.cos(lat2);
  const x = Math.cos(lat1) * Math.sin(lat2) - Math.sin(lat1) * Math.cos(lat2) * Math.cos(dLon);
  return (toDeg(Math.atan2(y, x)) + 360) % 360;
}

/** Rumbo predeterminado de la ruta Coatzacoalcos → Villa Allende (≈ 37°). */
export const CROSSING_MAP_BEARING = calculateBearing(
  CROSSING_ROUTE_POINTS[0],
  CROSSING_ROUTE_POINTS[CROSSING_ROUTE_POINTS.length - 1],
);

/**
 * Devuelve un punto interpolado a lo largo del trazo real del cruce (`progress` entre 0 y 1),
 * junto con el rumbo de ese segmento. Con `reverse = true` recorre de Villa Allende a Coatzacoalcos.
 */
export function interpolateRoutePoint(
  progress: number,
  reverse = false,
): GeoPoint & { heading: number } {
  const clamped = Math.min(1, Math.max(0, progress));
  const points = reverse ? [...CROSSING_ROUTE_POINTS].reverse() : CROSSING_ROUTE_POINTS;

  const segments: Array<{ from: GeoPoint; to: GeoPoint; length: number }> = [];
  let totalLength = 0;

  for (let i = 0; i < points.length - 1; i++) {
    const from = points[i];
    const to = points[i + 1];
    const dLat = to.latitude - from.latitude;
    const dLon = to.longitude - from.longitude;
    const length = Math.hypot(dLat, dLon);
    segments.push({ from, to, length });
    totalLength += length;
  }

  const target = clamped * totalLength;
  let traversed = 0;

  for (const segment of segments) {
    if (traversed + segment.length >= target || segment === segments[segments.length - 1]) {
      const localT =
        segment.length > 0 ? Math.min(1, Math.max(0, (target - traversed) / segment.length)) : 0;
      return {
        latitude: segment.from.latitude + (segment.to.latitude - segment.from.latitude) * localT,
        longitude:
          segment.from.longitude + (segment.to.longitude - segment.from.longitude) * localT,
        heading: Math.round(calculateBearing(segment.from, segment.to)),
      };
    }
    traversed += segment.length;
  }

  const last = points[points.length - 1];
  const prev = points[points.length - 2];
  return {
    latitude: last.latitude,
    longitude: last.longitude,
    heading: Math.round(calculateBearing(prev, last)),
  };
}

/** Extrae solo el nombre de pila del chofer para mostrarlo sin exponer apellidos. */
export function extractFirstName(fullName: string | null | undefined): string | null {
  if (!fullName) return null;
  const first = fullName.trim().split(/\s+/)[0];
  return first && first.length > 0 ? first : null;
}
