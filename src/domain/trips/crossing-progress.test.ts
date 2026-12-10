import { describe, expect, it } from "vitest";

import { CROSSING_ROUTE_POINTS, interpolateRoutePoint } from "@/domain/map/crossing-route";

import {
  calculateCrossingProgress,
  interpolateSvgPoint,
  projectPointOntoRoute,
  projectRouteToSvg,
} from "./crossing-progress";

const DEPARTED = new Date("2026-12-04T15:00:00.000Z");
const afterMin = (m: number) => new Date(DEPARTED.getTime() + m * 60_000);

describe("crossing-progress", () => {
  it("proyecta inicio, mitad y final de la ruta en ambos sentidos", () => {
    const start = CROSSING_ROUTE_POINTS[0];
    const end = CROSSING_ROUTE_POINTS[CROSSING_ROUTE_POINTS.length - 1];
    const mid = interpolateRoutePoint(0.5, false);

    expect(projectPointOntoRoute(start, false)).toBeCloseTo(0, 2);
    expect(projectPointOntoRoute(end, false)).toBeCloseTo(1, 2);
    expect(projectPointOntoRoute(mid, false)).toBeCloseTo(0.5, 1);

    // En sentido inverso (Villa Allende → Coatzacoalcos)
    expect(projectPointOntoRoute(end, true)).toBeCloseTo(0, 2);
    expect(projectPointOntoRoute(start, true)).toBeCloseTo(1, 2);
  });

  it("calcula el progreso por GPS y usa la velocidad cuando está en movimiento", () => {
    const mid = interpolateRoutePoint(0.5, false);
    const result = calculateCrossingProgress({
      position: { latitude: mid.latitude, longitude: mid.longitude },
      originDockCode: "COA",
      departedAt: DEPARTED,
      crossingMinutes: 10,
      speedKmh: 12,
      now: afterMin(5),
    });

    expect(result.basis).toBe("GPS");
    expect(result.percent).toBeGreaterThanOrEqual(45);
    expect(result.percent).toBeLessThanOrEqual(55);
    expect(result.remainingMinutes).toBeGreaterThanOrEqual(1);
    expect(result.remainingMinutes).toBeLessThanOrEqual(5);
  });

  it("sin velocidad suficiente estima minutos restantes con la duración típica", () => {
    const quarter = interpolateRoutePoint(0.25, true);
    const result = calculateCrossingProgress({
      position: { latitude: quarter.latitude, longitude: quarter.longitude },
      originDockCode: "VAL",
      departedAt: DEPARTED,
      crossingMinutes: 10,
      speedKmh: 0.5,
      now: afterMin(2),
    });

    expect(result.basis).toBe("GPS");
    expect(result.percent).toBeGreaterThanOrEqual(20);
    expect(result.percent).toBeLessThanOrEqual(30);
    expect(result.remainingMinutes).toBe(8);
  });

  it("sin GPS calcula progreso por horario y lo topa en 95 %", () => {
    const half = calculateCrossingProgress({
      position: null,
      originDockCode: "COA",
      departedAt: DEPARTED,
      crossingMinutes: 10,
      now: afterMin(5),
    });
    expect(half).toEqual({ ratio: 0.5, percent: 50, remainingMinutes: 5, basis: "SCHEDULE" });

    const longTrip = calculateCrossingProgress({
      position: null,
      originDockCode: "COA",
      departedAt: DEPARTED,
      crossingMinutes: 10,
      now: afterMin(14),
    });
    expect(longTrip.percent).toBe(95);
    expect(longTrip.remainingMinutes).toBe(0);
  });

  it("proyecta el trazo a coordenadas SVG e interpola la posición de la embarcación", () => {
    const svgPoints = projectRouteToSvg(false, 280, 76, 24, 16);
    expect(svgPoints).toHaveLength(CROSSING_ROUTE_POINTS.length);
    expect(svgPoints[0].x).toBe(24);
    expect(svgPoints[svgPoints.length - 1].x).toBe(256);

    const atStart = interpolateSvgPoint(svgPoints, 0);
    const atEnd = interpolateSvgPoint(svgPoints, 1);
    const atMid = interpolateSvgPoint(svgPoints, 0.5);
    expect(atStart).toEqual(svgPoints[0]);
    expect(atEnd).toEqual(svgPoints[svgPoints.length - 1]);
    expect(atMid.x).toBeGreaterThan(svgPoints[0].x);
    expect(atMid.x).toBeLessThan(svgPoints[svgPoints.length - 1].x);
  });
});
