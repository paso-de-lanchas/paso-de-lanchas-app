import { describe, expect, it } from "vitest";

import {
  calculateBearing,
  CROSSING_MAP_BEARING,
  CROSSING_ROUTE_POINTS,
  DOCK_COORDINATES,
  extractFirstName,
  interpolateRoutePoint,
} from "./crossing-route";

describe("crossing-route", () => {
  it("calcula el rumbo de Coatzacoalcos hacia Villa Allende alrededor de 37°", () => {
    expect(CROSSING_MAP_BEARING).toBeGreaterThan(34);
    expect(CROSSING_MAP_BEARING).toBeLessThan(41);

    const reverseBearing = calculateBearing(
      CROSSING_ROUTE_POINTS[CROSSING_ROUTE_POINTS.length - 1],
      CROSSING_ROUTE_POINTS[0],
    );
    expect(reverseBearing).toBeGreaterThan(214);
    expect(reverseBearing).toBeLessThan(221);
  });

  it("calcula rumbos cardinales conocidos con precisión", () => {
    const north = calculateBearing(
      { latitude: 18, longitude: -94 },
      { latitude: 19, longitude: -94 },
    );
    const east = calculateBearing(
      { latitude: 18, longitude: -94 },
      { latitude: 18, longitude: -93 },
    );
    expect(north).toBeCloseTo(0, 1);
    expect(east).toBeCloseTo(90, 0);
  });

  it("interpola puntos sobre el trazo real en ambos sentidos", () => {
    const start = interpolateRoutePoint(0);
    const mid = interpolateRoutePoint(0.5);
    const end = interpolateRoutePoint(1);

    expect(start.latitude).toBeCloseTo(CROSSING_ROUTE_POINTS[0].latitude, 6);
    expect(start.longitude).toBeCloseTo(CROSSING_ROUTE_POINTS[0].longitude, 6);
    expect(end.latitude).toBeCloseTo(
      CROSSING_ROUTE_POINTS[CROSSING_ROUTE_POINTS.length - 1].latitude,
      6,
    );
    expect(end.longitude).toBeCloseTo(
      CROSSING_ROUTE_POINTS[CROSSING_ROUTE_POINTS.length - 1].longitude,
      6,
    );
    expect(mid.latitude).toBeGreaterThan(start.latitude);
    expect(mid.latitude).toBeLessThan(end.latitude);

    const revStart = interpolateRoutePoint(0, true);
    expect(revStart.latitude).toBeCloseTo(end.latitude, 6);
    expect(revStart.heading).toBeGreaterThan(180);
  });

  it("conserva coordenadas reales de ambos muelles", () => {
    expect(DOCK_COORDINATES.COA.latitude).toBeCloseTo(18.145843, 6);
    expect(DOCK_COORDINATES.VAL.latitude).toBeCloseTo(18.149288, 6);
  });

  it("extrae solo el nombre de pila sin exponer apellidos", () => {
    expect(extractFirstName("Ramón Cruz Hernández")).toBe("Ramón");
    expect(extractFirstName("  Eduardo  ")).toBe("Eduardo");
    expect(extractFirstName("")).toBeNull();
    expect(extractFirstName(null)).toBeNull();
  });
});
